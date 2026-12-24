import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import argon2 from 'argon2';
import type { Db } from 'mongodb';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type BusinessTypeDoc,
  type InvitationDoc,
  type MembershipDoc,
  type MessageTemplateDoc,
  type NumberSequenceDoc,
  type PlanDoc,
  type ServiceCardDoc,
  type SubscriptionDoc,
  type TenantDoc,
  type UserDoc,
} from '../db/collections.js';
import { TenantRepositoryFactory } from '../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import { normalizePhoneE164 } from '../common/crypto/crypto.utils.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { AuditService } from '../common/audit/audit.service.js';
import { OtpService, type OtpChannel } from './otp.service.js';
import { TokenService } from './token.service.js';
import type { TenantAuthContext } from './guards/tenant-auth.guard.js';

const MAX_PASSWORD_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

@Injectable()
export class TenantAuthService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async requestOtp(params: {
    channel: OtpChannel;
    destination: string;
    purpose?: 'login' | 'signup' | 'password_reset';
  }) {
    return this.otp.requestOtp(params);
  }

  async verifyOtp(params: {
    channel: OtpChannel;
    destination: string;
    code: string;
    purpose?: 'login' | 'signup';
    name?: string;
    tenant_id?: string;
    portal?: 'owner' | 'employee';
  }) {
    const purpose = params.purpose ?? 'login';
    const { destination } = await this.otp.verifyOtp({
      channel: params.channel,
      destination: params.destination,
      code: params.code,
      purpose,
    });

    const usersCol = this.db.collection<UserDoc>(COLLECTIONS.USERS);
    const query = params.channel === 'email' ? { email: destination } : { phone: destination };
    let user = await usersCol.findOne(query);
    const now = new Date();

    if (!user) {
      user = {
        _id: uuidv7(),
        name: params.name?.trim() || 'Shop Owner',
        email: params.channel === 'email' ? destination : null,
        phone: params.channel === 'email' ? null : destination,
        password_hash: null,
        failed_attempts: 0,
        locked_until: null,
        created_at: now,
        updated_at: now,
      };
      await usersCol.insertOne(user);
    }

    const memberships = await this.db
      .collection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS)
      .find({ user_id: user._id, status: 'active', deleted_at: null })
      .toArray();

    if (memberships.length === 0) {
      const signup_token = await this.tokens.signSignupToken({
        userId: user._id,
        channel: params.channel,
        destination,
      });
      return {
        needs_onboarding: true,
        access_token: null,
        refresh_token: null,
        active_tenant_id: null,
        signup_token,
      };
    }

    const selected =
      (params.tenant_id ? memberships.find((m) => m.tenantId === params.tenant_id) : undefined) ??
      memberships[0]!;

    const pair = await this.issueTenantTokenPair(user._id, selected.tenantId, selected.role);
    return {
      needs_onboarding: false,
      ...pair,
      active_tenant_id: selected.tenantId,
    };
  }

  async loginPassword(params: {
    identifier: string;
    password: string;
    tenant_id?: string;
    portal?: 'owner' | 'employee';
  }) {
    const raw = params.identifier.trim();
    const isEmail = raw.includes('@');
    let query: Record<string, unknown>;
    if (isEmail) {
      query = { email: raw.toLowerCase() };
    } else {
      try {
        query = { phone: normalizePhoneE164(raw) };
      } catch {
        throw new UnauthorizedException({
          code: 'invalid_credentials',
          message: 'Invalid credentials',
        });
      }
    }

    const usersCol = this.db.collection<UserDoc>(COLLECTIONS.USERS);
    const user = await usersCol.findOne(query);
    if (!user || !user.password_hash) {
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid credentials',
      });
    }

    const now = new Date();
    if (user.locked_until && user.locked_until > now) {
      throw new UnauthorizedException({
        code: 'account_locked',
        message: 'Account temporarily locked due to too many failed attempts. Try again later.',
      });
    }

    const valid = await argon2.verify(user.password_hash, params.password);
    if (!valid) {
      const nextFailures = user.failed_attempts + 1;
      const lockedUntil = nextFailures >= MAX_PASSWORD_FAILURES ? new Date(now.getTime() + LOCKOUT_MS) : null;
      await usersCol.updateOne(
        { _id: user._id },
        { $set: { failed_attempts: nextFailures, locked_until: lockedUntil, updated_at: now } },
      );
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid credentials',
      });
    }

    await usersCol.updateOne(
      { _id: user._id },
      { $set: { failed_attempts: 0, locked_until: null, updated_at: now } },
    );

    const memberships = await this.db
      .collection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS)
      .find({ user_id: user._id, status: 'active', deleted_at: null })
      .toArray();

    if (memberships.length === 0) {
      return {
        needs_onboarding: true,
        access_token: null,
        refresh_token: null,
        active_tenant_id: null,
      };
    }

    const selected =
      (params.tenant_id ? memberships.find((m) => m.tenantId === params.tenant_id) : undefined) ??
      memberships[0]!;

    const pair = await this.issueTenantTokenPair(user._id, selected.tenantId, selected.role);
    return {
      needs_onboarding: false,
      ...pair,
      active_tenant_id: selected.tenantId,
    };
  }

  async resetPassword(params: {
    channel: OtpChannel;
    destination: string;
    code: string;
    new_password: string;
  }): Promise<{ ok: boolean }> {
    const { destination } = await this.otp.verifyOtp({
      channel: params.channel,
      destination: params.destination,
      code: params.code,
      purpose: 'password_reset',
    });

    const query = params.channel === 'email' ? { email: destination } : { phone: destination };
    const usersCol = this.db.collection<UserDoc>(COLLECTIONS.USERS);
    const user = await usersCol.findOne(query);
    if (!user) {
      throw new NotFoundException({ code: 'not_found', message: 'User not found' });
    }

    const passwordHash = await argon2.hash(params.new_password, { type: argon2.argon2id });
    await usersCol.updateOne(
      { _id: user._id },
      {
        $set: {
          password_hash: passwordHash,
          failed_attempts: 0,
          locked_until: null,
          updated_at: new Date(),
        },
      },
    );

    await this.tokens.revokeAllForSubject('tenant', user._id);
    return { ok: true };
  }

  async createWorkspace(params: {
    business_name: string;
    business_type_key: string;
    owner_name: string;
    phone?: string;
    email?: string;
    password?: string;
    country_code?: string;
    timezone?: string;
    currency?: string;
    address?: string;
    signup_token?: string;
    authenticatedUserId?: string;
  }) {
    const bt = await this.db
      .collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES)
      .findOne({ key: params.business_type_key as BusinessTypeDoc['key'] });

    if (!bt) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Invalid business_type_key',
      });
    }

    const defaultPlan =
      (await this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ is_default: true, is_active: true })) ??
      (await this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ is_active: true }));

    if (!defaultPlan) {
      throw new BadRequestException({ code: 'missing_plan', message: 'No active plan available' });
    }

    const now = new Date();
    const usersCol = this.db.collection<UserDoc>(COLLECTIONS.USERS);
    let userId = params.authenticatedUserId;

    if (!userId && params.signup_token) {
      const claims = await this.tokens.verifySignupToken(params.signup_token);
      userId = claims.sub;
    }

    const normalizedEmail = params.email?.trim().toLowerCase() ?? null;
    const countryCode = params.country_code?.trim();
    const timezone = params.timezone?.trim();
    const currency = params.currency?.trim();
    if (!countryCode || !timezone || !currency) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'country_code, timezone, and currency are required',
      });
    }
    const normalizedPhone = params.phone ? normalizePhoneE164(params.phone, countryCode) : null;

    if (!userId) {
      if (!normalizedEmail && !normalizedPhone) {
        throw new BadRequestException({
          code: 'validation_failed',
          message: 'Phone or email is required',
        });
      }
      const existing = await usersCol.findOne({
        $or: [
          ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
          ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
        ],
      });
      if (existing) {
        throw new ConflictException({
          code: 'account_exists',
          message: 'An account with this phone or email already exists. Please sign in.',
        });
      }
      userId = uuidv7();
      const passwordHash = params.password
        ? await argon2.hash(params.password, { type: argon2.argon2id })
        : null;
      await usersCol.insertOne({
        _id: userId,
        name: params.owner_name.trim(),
        email: normalizedEmail,
        phone: normalizedPhone,
        password_hash: passwordHash,
        failed_attempts: 0,
        locked_until: null,
        created_at: now,
        updated_at: now,
      });
    } else {
      await usersCol.updateOne(
        { _id: userId },
        { $set: { name: params.owner_name.trim(), updated_at: now } },
      );
    }

    const tenantId = uuidv7();
    const trialEndsAt = new Date(now.getTime() + defaultPlan.trial_days * 24 * 60 * 60 * 1000);
    await this.db.collection<TenantDoc>(COLLECTIONS.TENANTS).insertOne({
      _id: tenantId,
      business_name: params.business_name.trim(),
      business_type_key: bt.key,
      card_prefix: bt.card_prefix,
      country_code: countryCode,
      timezone,
      currency,
      phone: normalizedPhone,
      address: params.address?.trim() ?? null,
      whatsapp_app: 'whatsapp',
      status: 'trial',
      plan_id: defaultPlan._id,
      trial_ends_at: trialEndsAt,
      owner_user_id: userId,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    await this.db.collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS).insertOne({
      _id: uuidv7(),
      tenantId,
      plan_id: defaultPlan._id,
      status: 'trial',
      gateway: 'manual',
      gateway_subscription_id: null,
      current_period_start: now,
      current_period_end: trialEndsAt,
      grace_ends_at: null,
      cancel_at_period_end: false,
      created_at: now,
      updated_at: now,
    });

    const membershipsRepo = this.repoFactory.forCollection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS);
    await membershipsRepo.insertOne(tenantId, {
      _id: uuidv7(),
      user_id: userId,
      role: 'owner',
      status: 'active',
      notification_prefs: { digest_enabled: true, digest_hour: 18, assigned_only: false },
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    const templatesRepo = this.repoFactory.forCollection<MessageTemplateDoc>(
      COLLECTIONS.MESSAGE_TEMPLATES,
    );
    for (const [key, body] of Object.entries(bt.default_templates) as Array<
      [keyof typeof bt.default_templates, string]
    >) {
      await templatesRepo.insertOne(tenantId, {
        _id: uuidv7(),
        key,
        body,
        created_at: now,
        updated_at: now,
        version: 1,
      });
    }

    await this.db.collection<NumberSequenceDoc>(COLLECTIONS.NUMBER_SEQUENCES).insertOne({
      _id: uuidv7(),
      tenantId,
      prefix: bt.card_prefix,
      seq: 0,
      created_at: now,
    });

    await this.audit.record({
      actorType: 'tenant_user',
      actorId: userId,
      tenantId,
      action: 'tenant.created',
      targetType: 'tenant',
      targetId: tenantId,
      afterState: { business_name: params.business_name.trim(), business_type_key: bt.key },
    });

    return this.issueTenantTokenPair(userId, tenantId, 'owner');
  }

  async refresh(refreshToken: string) {
    const rotated = await this.tokens.rotateRefreshToken('tenant', refreshToken);
    if (!rotated.tenantId) {
      throw new UnauthorizedException({
        code: 'invalid_refresh_token',
        message: 'Refresh token missing workspace context',
      });
    }

    const membershipsRepo = this.repoFactory.forCollection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS);
    const membership = await membershipsRepo.findOne(rotated.tenantId, {
      user_id: rotated.subjectId,
      status: 'active',
    });

    if (!membership) {
      throw new UnauthorizedException({
        code: 'membership_inactive',
        message: 'Workspace membership is inactive',
      });
    }

    const access_token = await this.tokens.signTenantAccessToken({
      sub: rotated.subjectId,
      tenant_id: rotated.tenantId,
      role: membership.role,
    });

    return { access_token, refresh_token: rotated.newRawToken };
  }

  async logout(refreshToken?: string): Promise<{ ok: boolean }> {
    if (refreshToken) {
      await this.tokens.revokeRefreshToken('tenant', refreshToken);
    }
    return { ok: true };
  }

  async switchTenant(userId: string, targetTenantId: string) {
    const membershipsRepo = this.repoFactory.forCollection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS);
    const membership = await membershipsRepo.findOne(targetTenantId, {
      user_id: userId,
      status: 'active',
    });
    if (!membership) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Not a member of the requested workspace',
      });
    }
    return this.issueTenantTokenPair(userId, targetTenantId, membership.role);
  }

  async previewInvitation(inviteCode: string) {
    const inv = await this.db
      .collection<InvitationDoc>(COLLECTIONS.INVITATIONS)
      .findOne({ invite_code: inviteCode.trim(), status: 'pending', deleted_at: null });
    if (!inv || inv.expires_at <= new Date()) {
      throw new NotFoundException({ code: 'not_found', message: 'Invitation not found or expired' });
    }
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: inv.tenantId, deleted_at: null });
    return {
      invite_code: inv.invite_code,
      role: inv.role,
      email: inv.email,
      phone: inv.phone,
      business_name: tenant?.business_name ?? 'ServiceCard Workspace',
    };
  }

  async acceptInvitation(params: {
    invite_code: string;
    name: string;
    email?: string;
    phone?: string;
    password?: string;
  }) {
    const invCol = this.db.collection<InvitationDoc>(COLLECTIONS.INVITATIONS);
    const inv = await invCol.findOne({
      invite_code: params.invite_code.trim(),
      status: 'pending',
      deleted_at: null,
    });
    if (!inv || inv.expires_at <= new Date()) {
      throw new NotFoundException({ code: 'not_found', message: 'Invitation not found or expired' });
    }

    const now = new Date();
    const email = (params.email ?? inv.email)?.trim().toLowerCase() ?? null;
    const rawPhone = params.phone ?? inv.phone;
    const phone = rawPhone ? normalizePhoneE164(rawPhone) : null;

    const usersCol = this.db.collection<UserDoc>(COLLECTIONS.USERS);
    let user = await usersCol.findOne({
      $or: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
    });

    if (!user) {
      const passwordHash = params.password
        ? await argon2.hash(params.password, { type: argon2.argon2id })
        : null;
      user = {
        _id: uuidv7(),
        name: params.name.trim(),
        email,
        phone,
        password_hash: passwordHash,
        failed_attempts: 0,
        locked_until: null,
        created_at: now,
        updated_at: now,
      };
      await usersCol.insertOne(user);
    }

    const membershipsRepo = this.repoFactory.forCollection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS);
    const existingMem = await membershipsRepo.findOne(inv.tenantId, { user_id: user._id });
    if (!existingMem) {
      await membershipsRepo.insertOne(inv.tenantId, {
        _id: uuidv7(),
        user_id: user._id,
        role: inv.role,
        status: 'active',
        notification_prefs: { digest_enabled: true, digest_hour: 18, assigned_only: inv.role === 'practitioner' },
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      });
    }

    await invCol.updateOne({ _id: inv._id }, { $set: { status: 'accepted', updated_at: now } });

    const pair = await this.issueTenantTokenPair(user._id, inv.tenantId, inv.role);
    return {
      needs_onboarding: false,
      ...pair,
      active_tenant_id: inv.tenantId,
    };
  }

  async getMe(auth: TenantAuthContext) {
    const [user, tenant, plan] = await Promise.all([
      this.db.collection<UserDoc>(COLLECTIONS.USERS).findOne({ _id: auth.userId }),
      this.db.collection<TenantDoc>(COLLECTIONS.TENANTS).findOne({ _id: auth.tenantId, deleted_at: null }),
      this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({}),
    ]);

    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Workspace not found' });
    }

    const [businessType, activePlan, allMemberships] = await Promise.all([
      this.db
        .collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES)
        .findOne({ key: tenant.business_type_key as BusinessTypeDoc['key'] }),
      this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ _id: tenant.plan_id }) ?? plan,
      this.db
        .collection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS)
        .find({ user_id: auth.userId, status: 'active', deleted_at: null })
        .toArray(),
    ]);

    const membershipsRepo = this.repoFactory.forCollection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS);
    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);

    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);

    const [usersCount, apptsThisMonth, openCardsCount] = await Promise.all([
      membershipsRepo.countDocuments(auth.tenantId, { status: 'active' }),
      apptsRepo.countDocuments(auth.tenantId, { scheduled_at: { $gte: monthStart } }),
      cardsRepo.countDocuments(auth.tenantId, { status: { $ne: 'closed' } }),
    ]);

    const tenantIds = allMemberships.map((m) => m.tenantId);
    const memberTenants = tenantIds.length
      ? await this.db
          .collection<TenantDoc>(COLLECTIONS.TENANTS)
          .find({ _id: { $in: tenantIds }, deleted_at: null })
          .toArray()
      : [];
    const tenantMap = new Map(memberTenants.map((t) => [t._id, t]));

    return {
      user: user
        ? {
            id: user._id,
            name: user.name,
            email: user.email,
            phone_e164: user.phone,
            phone: user.phone,
            mfa_enabled: false,
          }
        : {
            id: auth.userId,
            name: 'Support Impersonation',
            email: null,
            phone_e164: null,
            phone: null,
            mfa_enabled: false,
          },
      role: auth.role,
      is_impersonation: auth.isImpersonation,
      session: {
        is_read_only: auth.isImpersonation,
        impersonated_by: auth.impersonatedBy,
      },
      permissions: TENANT_PERMISSIONS[auth.role],
      active_tenant: {
        id: tenant._id,
        name: tenant.business_name,
        business_name: tenant.business_name,
        business_type_key: tenant.business_type_key,
        card_prefix: tenant.card_prefix,
        country_code: tenant.country_code,
        timezone: tenant.timezone,
        currency: tenant.currency,
        phone: tenant.phone,
        address: tenant.address,
        whatsapp_app: tenant.whatsapp_app,
        hide_clinic_notes: tenant.hide_clinic_notes ?? false,
        theme_key: tenant.theme_key ?? 'royal_navy',
        status: tenant.status,
        trial_ends_at: tenant.trial_ends_at?.toISOString() ?? null,
        settings: {
          phone: tenant.phone ?? undefined,
          address: tenant.address ?? undefined,
          whatsapp_app: tenant.whatsapp_app,
          hide_clinic_notes: tenant.hide_clinic_notes ?? false,
          theme_key: tenant.theme_key ?? 'royal_navy',
        },
      },
      preset: businessType
        ? {
            key: businessType.key,
            label: businessType.name,
            practitioner_label: businessType.practitioner_label,
            card_label: businessType.card_label,
            item_label: businessType.item_label,
            issue_label: businessType.issue_label,
            search_hint: businessType.search_hint,
            card_prefix: businessType.card_prefix,
            services: businessType.services,
            card_statuses: businessType.card_statuses,
            has_visits: businessType.has_visits,
            has_warranty: businessType.has_warranty,
          }
        : null,
      business_type: businessType,
      plan: activePlan
        ? {
            id: activePlan._id,
            code: activePlan.key,
            key: activePlan.key,
            name: activePlan.name,
            limits: activePlan.limits,
            features: activePlan.features,
          }
        : null,
      usage: {
        users: usersCount,
        appointments_this_month: apptsThisMonth,
        open_cards: openCardsCount,
      },
      memberships: allMemberships.map((m) => ({
        id: m._id,
        tenant_id: m.tenantId,
        tenant_name: tenantMap.get(m.tenantId)?.business_name ?? 'Workspace',
        tenant_status: tenantMap.get(m.tenantId)?.status ?? 'active',
        role: m.role,
      })),
      workspaces: allMemberships.map((m) => ({
        tenant_id: m.tenantId,
        role: m.role,
      })),
    };
  }

  private async issueTenantTokenPair(userId: string, tenantId: string, role: MembershipDoc['role']) {
    const [access_token, refresh] = await Promise.all([
      this.tokens.signTenantAccessToken({ sub: userId, tenant_id: tenantId, role }),
      this.tokens.issueRefreshToken({ subjectType: 'tenant', subjectId: userId, tenantId }),
    ]);
    return { access_token, refresh_token: refresh.rawToken };
  }
}
