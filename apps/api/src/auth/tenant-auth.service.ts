import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import argon2 from 'argon2';
import type { Pool } from 'pg';
import { TENANT_PERMISSIONS, type TenantRole } from '@counterdesk/contracts/permissions';
import { AuditService } from '../common/audit/audit.service.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import {
  generateOpaqueToken,
  normalizePhoneE164,
  sha256Hex,
  verifyTotpCode,
  decryptAesGcm,
} from '../common/crypto/crypto.utils.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import type { AppEnv } from '../config/env.schema.js';
import { PG_POOL } from '../infra/infra.tokens.js';
import { OtpService, type OtpChannel, type OtpPurpose } from './otp.service.js';
import { SessionCacheService } from './session-cache.service.js';
import { TokenService } from './token.service.js';
import type { TenantAuthContext } from './guards/tenant-auth.guard.js';

@Injectable()
export class TenantAuthService {
  private readonly encryptionKey: string;

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(ConfigService) config: ConfigService<AppEnv, true>,
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(SessionCacheService) private readonly sessions: SessionCacheService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
  ) {
    this.encryptionKey =
      config.get('CLINIC_ENCRYPTION_KEY', { infer: true }) ??
      config.get('JWT_TENANT_SECRET', { infer: true });
  }

  async requestOtp(params: {
    channel: OtpChannel;
    destination: string;
    purpose: OtpPurpose;
    ip?: string | null;
  }) {
    const res = await this.otp.requestOtp(params);
    return { sent: true, expires_in_seconds: res.expiresInSeconds };
  }

  async verifyOtp(params: {
    channel: OtpChannel;
    destination: string;
    code: string;
    purpose: OtpPurpose;
    name?: string;
    tenantId?: string;
    ip?: string | null;
    userAgent?: string | null;
  }) {
    const { normalizedDestination } = await this.otp.verifyOtp({
      channel: params.channel,
      destination: params.destination,
      code: params.code,
      purpose: params.purpose,
    });

    const isEmail = params.channel === 'email';
    let user = await this.findUserByIdentifier(normalizedDestination, isEmail);

    if (!user) {
      if (params.purpose === 'login') {
        // Create account seamlessly for OTP onboarding flow
        const newId = uuidv7();
        const inserted = await this.pool.query<{
          id: string;
          name: string;
          email: string | null;
          phone_e164: string | null;
          status: string;
        }>(
          `INSERT INTO users (id, email, phone_e164, name, status)
           VALUES ($1, $2, $3, $4, 'active')
           RETURNING id, name, email, phone_e164, status`,
          [
            newId,
            isEmail ? normalizedDestination : null,
            isEmail ? null : normalizedDestination,
            params.name?.trim() || 'Shop Owner',
          ],
        );
        user = inserted.rows[0]!;
      } else {
        throw new UnauthorizedException({
          code: 'invalid_credentials',
          message: 'Account not found',
        });
      }
    }

    if (user.status !== 'active') {
      throw new ForbiddenException({
        code: 'account_disabled',
        message: 'User account is disabled or locked',
      });
    }

    const memberships = await this.getUserMemberships(user.id);
    if (memberships.length === 0) {
      return {
        needs_onboarding: true,
        user: { id: user.id, name: user.name, email: user.email, phone_e164: user.phone_e164 },
        memberships: [],
        access_token: null,
        refresh_token: null,
        active_tenant_id: null,
      };
    }

    const target = params.tenantId
      ? memberships.find((m) => m.tenant_id === params.tenantId)
      : memberships[0];

    if (!target) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'No active membership in requested workspace',
      });
    }

    const sessionTokens = await this.createSessionTokens({
      userId: user.id,
      membership: target,
      ip: params.ip,
      userAgent: params.userAgent,
    });

    return {
      needs_onboarding: false,
      user: { id: user.id, name: user.name, email: user.email, phone_e164: user.phone_e164 },
      memberships,
      ...sessionTokens,
      active_tenant_id: target.tenant_id,
    };
  }

  async loginWithPassword(params: {
    identifier: string;
    password: string;
    tenantId?: string;
    totpCode?: string;
    ip?: string | null;
    userAgent?: string | null;
  }) {
    const isEmail = params.identifier.includes('@');
    const normalized = isEmail
      ? params.identifier.trim().toLowerCase()
      : normalizePhoneE164(params.identifier);

    const { rows } = await this.pool.query<{
      id: string;
      name: string;
      email: string | null;
      phone_e164: string | null;
      password_hash: string | null;
      totp_secret_enc: string | null;
      mfa_enabled: boolean;
      status: string;
      failed_login_attempts: number;
      locked_until: Date | null;
    }>(
      isEmail
        ? `SELECT id, name, email, phone_e164, password_hash, totp_secret_enc, mfa_enabled, status, failed_login_attempts, locked_until
             FROM users WHERE lower(email) = $1 AND deleted_at IS NULL`
        : `SELECT id, name, email, phone_e164, password_hash, totp_secret_enc, mfa_enabled, status, failed_login_attempts, locked_until
             FROM users WHERE phone_e164 = $1 AND deleted_at IS NULL`,
      [normalized],
    );

    const user = rows[0];
    if (!user || !user.password_hash) {
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid credentials',
      });
    }

    if (user.locked_until && user.locked_until.getTime() > Date.now()) {
      throw new ForbiddenException({
        code: 'account_locked',
        message: 'Account temporarily locked after failed attempts. Try again later.',
      });
    }

    if (user.status !== 'active') {
      throw new ForbiddenException({
        code: 'account_disabled',
        message: 'Account is disabled',
      });
    }

    const passwordOk = await argon2.verify(user.password_hash, params.password);
    if (!passwordOk) {
      const nextAttempts = user.failed_login_attempts + 1;
      const shouldLock = nextAttempts >= 5;
      await this.pool.query(
        `UPDATE users
            SET failed_login_attempts = $1,
                locked_until = CASE WHEN $2 THEN now() + interval '15 minutes' ELSE locked_until END
          WHERE id = $3`,
        [nextAttempts, shouldLock, user.id],
      );
      if (shouldLock) {
        await this.audit.record({
          actorType: 'tenant_user',
          actorId: user.id,
          action: 'auth.account_locked',
          targetType: 'user',
          targetId: user.id,
          ip: params.ip,
        });
      }
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid credentials',
      });
    }

    if (user.mfa_enabled && user.totp_secret_enc) {
      const secret = decryptAesGcm(user.totp_secret_enc, this.encryptionKey);
      if (!params.totpCode || !verifyTotpCode(secret, params.totpCode)) {
        throw new UnauthorizedException({
          code: 'mfa_invalid',
          message: 'Valid 6-digit authenticator code required',
        });
      }
    }

    await this.pool.query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = now() WHERE id = $1',
      [user.id],
    );

    const memberships = await this.getUserMemberships(user.id);
    if (memberships.length === 0) {
      throw new ForbiddenException({
        code: 'no_workspace',
        message: 'User has no active workspace memberships',
      });
    }

    const target = params.tenantId
      ? memberships.find((m) => m.tenant_id === params.tenantId)
      : memberships[0];
    if (!target) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'No active membership in requested workspace',
      });
    }

    const sessionTokens = await this.createSessionTokens({
      userId: user.id,
      membership: target,
      ip: params.ip,
      userAgent: params.userAgent,
    });

    return {
      user: { id: user.id, name: user.name, email: user.email, phone_e164: user.phone_e164 },
      memberships,
      ...sessionTokens,
      active_tenant_id: target.tenant_id,
    };
  }

  async createTenantWithOwner(params: {
    businessName: string;
    businessTypeKey: string;
    ownerName: string;
    phone?: string;
    email?: string;
    password?: string;
    countryCode: string;
    timezone: string;
    currency: string;
    address?: string;
    ip?: string | null;
    userAgent?: string | null;
  }) {
    if (!params.phone && !params.email) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Phone or email is required',
        fields: { phone: 'required' },
      });
    }

    const phoneE164 = params.phone ? normalizePhoneE164(params.phone, params.countryCode) : null;
    const emailNorm = params.email ? params.email.trim().toLowerCase() : null;
    const passwordHash = params.password
      ? await argon2.hash(params.password, { type: argon2.argon2id })
      : null;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const btRes = await client.query<{ id: string; card_prefix: string }>(
        `SELECT id, card_prefix FROM business_types WHERE key = $1 AND active = true AND deleted_at IS NULL`,
        [params.businessTypeKey],
      );
      const businessType = btRes.rows[0];
      if (!businessType) {
        throw new BadRequestException({
          code: 'validation_failed',
          message: 'Unknown business type preset',
          fields: { business_type: 'invalid' },
        });
      }

      const planRes = await client.query<{ id: string; trial_days: number }>(
        `SELECT id, trial_days FROM plans WHERE code = 'growth' AND active = true AND deleted_at IS NULL`,
      );
      const growthPlan = planRes.rows[0];
      if (!growthPlan) {
        throw new Error('Default Growth plan not configured');
      }

      // Check existing user conflict
      if (phoneE164) {
        const dup = await client.query('SELECT id FROM users WHERE phone_e164 = $1 AND deleted_at IS NULL', [
          phoneE164,
        ]);
        if ((dup.rowCount ?? 0) > 0) {
          throw new ConflictException({
            code: 'user_exists',
            message: 'An account with this phone number already exists',
          });
        }
      }
      if (emailNorm) {
        const dup = await client.query(
          'SELECT id FROM users WHERE lower(email) = $1 AND deleted_at IS NULL',
          [emailNorm],
        );
        if ((dup.rowCount ?? 0) > 0) {
          throw new ConflictException({
            code: 'user_exists',
            message: 'An account with this email already exists',
          });
        }
      }

      const userId = uuidv7();
      await client.query(
        `INSERT INTO users (id, email, phone_e164, name, password_hash, status)
         VALUES ($1, $2, $3, $4, $5, 'active')`,
        [userId, emailNorm, phoneE164, params.ownerName.trim(), passwordHash],
      );

      const tenantId = uuidv7();
      const trialEndsAt = new Date(Date.now() + growthPlan.trial_days * 86400 * 1000);
      await client.query(
        `INSERT INTO tenants (
          id, name, business_type_id, card_prefix, country_code, timezone, currency,
          status, trial_ends_at, owner_user_id, settings
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'trial', $8, $9, $10::jsonb)`,
        [
          tenantId,
          params.businessName.trim(),
          businessType.id,
          businessType.card_prefix,
          params.countryCode,
          params.timezone,
          params.currency,
          trialEndsAt.toISOString(),
          userId,
          JSON.stringify({
            phone: phoneE164 ?? '',
            address: params.address ?? '',
            whatsapp_app: 'whatsapp',
          }),
        ],
      );

      await client.query(
        `INSERT INTO subscriptions (tenant_id, plan_id, billing_period, status, gateway, current_period_end)
         VALUES ($1, $2, 'month', 'trial', 'manual', $3)`,
        [tenantId, growthPlan.id, trialEndsAt.toISOString()],
      );

      const membershipId = uuidv7();
      await client.query(
        `INSERT INTO memberships (id, tenant_id, user_id, role, status)
         VALUES ($1, $2, $3, 'owner', 'active')`,
        [membershipId, tenantId, userId],
      );

      await client.query(
        `INSERT INTO number_sequences (tenant_id, name, next_value) VALUES ($1, 'service_card', 1001)`,
        [tenantId],
      );

      await this.audit.record(
        {
          actorType: 'tenant_user',
          actorId: userId,
          tenantId,
          action: 'tenant.created',
          targetType: 'tenant',
          targetId: tenantId,
          ip: params.ip,
        },
        client,
      );

      await client.query('COMMIT');

      const sessionTokens = await this.createSessionTokens({
        userId,
        membership: {
          id: membershipId,
          tenant_id: tenantId,
          role: 'owner',
          permission_version: 1,
        },
        ip: params.ip,
        userAgent: params.userAgent,
      });

      return {
        tenant: { id: tenantId, name: params.businessName.trim(), status: 'trial' },
        user: { id: userId, name: params.ownerName.trim(), email: emailNorm, phone_e164: phoneE164 },
        ...sessionTokens,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async refreshSession(refreshToken: string) {
    const tokenHash = sha256Hex(refreshToken);
    const { rows } = await this.pool.query<{
      id: string;
      tenant_id: string;
      user_id: string;
      membership_id: string;
      is_read_only: boolean;
      impersonated_by_platform_user_id: string | null;
      revoked_at: Date | null;
      expires_at: Date;
    }>(
      `SELECT id, tenant_id, user_id, membership_id, is_read_only, impersonated_by_platform_user_id, revoked_at, expires_at
         FROM tenant_sessions
        WHERE refresh_token_hash = $1`,
      [tokenHash],
    );

    const session = rows[0];
    if (!session || session.revoked_at !== null || session.expires_at.getTime() <= Date.now()) {
      if (session) {
        // Refresh token reuse or expired session: revoke the session defensively
        await this.sessions.revokeTenantSession(session.id);
      }
      throw new UnauthorizedException({
        code: 'invalid_refresh_token',
        message: 'Refresh token is invalid or expired',
      });
    }

    const live = await this.sessions.getLiveMembershipState(session.membership_id);
    if (!live || live.membershipStatus !== 'active' || live.userStatus !== 'active') {
      await this.sessions.revokeTenantSession(session.id);
      throw new UnauthorizedException({
        code: 'membership_inactive',
        message: 'Membership is inactive',
      });
    }

    const nextRefresh = generateOpaqueToken(32);
    const nextHash = sha256Hex(nextRefresh);

    const rotated = await this.pool.query(
      `UPDATE tenant_sessions
          SET refresh_token_hash = $1,
              expires_at = now() + interval '30 days'
        WHERE id = $2 AND refresh_token_hash = $3 AND revoked_at IS NULL`,
      [nextHash, session.id, tokenHash],
    );

    if (rotated.rowCount === 0) {
      throw new UnauthorizedException({
        code: 'invalid_refresh_token',
        message: 'Refresh token rotation failed',
      });
    }

    const accessToken = await this.tokens.signTenantAccessToken({
      sub: live.userId,
      tid: live.tenantId,
      mid: live.membershipId,
      sid: session.id,
      role: live.role,
      pv: live.permissionVersion,
      ro: session.is_read_only,
      impBy: session.impersonated_by_platform_user_id ?? undefined,
    });

    return { access_token: accessToken, refresh_token: nextRefresh };
  }

  async switchTenant(auth: TenantAuthContext, targetTenantId: string, ip?: string | null, ua?: string | null) {
    const memberships = await this.getUserMemberships(auth.userId);
    const target = memberships.find((m) => m.tenant_id === targetTenantId);
    if (!target) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'You do not have active access to that workspace',
      });
    }

    await this.sessions.revokeTenantSession(auth.sessionId);
    const tokens = await this.createSessionTokens({
      userId: auth.userId,
      membership: target,
      ip,
      userAgent: ua,
    });

    return {
      active_tenant_id: targetTenantId,
      ...tokens,
    };
  }

  async logout(auth: TenantAuthContext): Promise<{ ok: true }> {
    await this.sessions.revokeTenantSession(auth.sessionId);
    return { ok: true };
  }

  async getMe(auth: TenantAuthContext) {
    const userRes = await this.pool.query<{
      id: string;
      name: string;
      email: string | null;
      phone_e164: string | null;
      mfa_enabled: boolean;
    }>('SELECT id, name, email, phone_e164, mfa_enabled FROM users WHERE id = $1', [auth.userId]);

    const memberships = await this.getUserMemberships(auth.userId);

    const tenantRes = await this.pool.query<{
      id: string;
      name: string;
      card_prefix: string;
      country_code: string;
      timezone: string;
      currency: string;
      status: string;
      trial_ends_at: Date | null;
      settings: Record<string, unknown>;
      bt_key: string;
      bt_label: string;
      practitioner_label: string;
      card_label: string;
      item_label: string;
      issue_label: string;
      search_hint: string;
      services: unknown[];
      card_statuses: unknown[];
      has_visits: boolean;
      has_warranty: boolean;
      plan_code: string | null;
      plan_name: string | null;
      plan_limits: Record<string, unknown> | null;
      plan_features: Record<string, unknown> | null;
    }>(
      `SELECT t.id, t.name, t.card_prefix, t.country_code, t.timezone, t.currency,
              t.status, t.trial_ends_at, t.settings,
              bt.key AS bt_key, bt.label AS bt_label, bt.practitioner_label, bt.card_label,
              bt.item_label, bt.issue_label, bt.search_hint, bt.services, bt.card_statuses,
              bt.has_visits, bt.has_warranty,
              p.code AS plan_code, p.name AS plan_name, p.limits AS plan_limits, p.features AS plan_features
         FROM tenants t
         JOIN business_types bt ON bt.id = t.business_type_id
         LEFT JOIN subscriptions s ON s.tenant_id = t.id
         LEFT JOIN plans p ON p.id = s.plan_id
        WHERE t.id = $1`,
      [auth.tenantId],
    );

    const tenantRow = tenantRes.rows[0];
    const client = await this.pool.connect();
    let usage = { users: 0, appointments_this_month: 0, open_cards: 0 };
    try {
      const lu = await this.planLimits.getLimitsAndUsage(client, auth.tenantId);
      usage = lu.usage;
    } finally {
      client.release();
    }

    return {
      user: userRes.rows[0],
      memberships,
      active_tenant: tenantRow
        ? {
            id: tenantRow.id,
            name: tenantRow.name,
            card_prefix: tenantRow.card_prefix,
            country_code: tenantRow.country_code,
            timezone: tenantRow.timezone,
            currency: tenantRow.currency,
            status: tenantRow.status,
            trial_ends_at: tenantRow.trial_ends_at,
            settings: tenantRow.settings,
          }
        : null,
      preset: tenantRow
        ? {
            key: tenantRow.bt_key,
            label: tenantRow.bt_label,
            practitioner_label: tenantRow.practitioner_label,
            card_label: tenantRow.card_label,
            item_label: tenantRow.item_label,
            issue_label: tenantRow.issue_label,
            search_hint: tenantRow.search_hint,
            card_prefix: tenantRow.card_prefix,
            services: tenantRow.services,
            card_statuses: tenantRow.card_statuses,
            has_visits: tenantRow.has_visits,
            has_warranty: tenantRow.has_warranty,
          }
        : null,
      plan: tenantRow?.plan_code
        ? {
            code: tenantRow.plan_code,
            name: tenantRow.plan_name,
            limits: tenantRow.plan_limits,
            features: tenantRow.plan_features,
          }
        : null,
      usage,
      role: auth.role,
      permissions: TENANT_PERMISSIONS[auth.role],
      session: {
        is_read_only: auth.isReadOnly,
        impersonated_by: auth.impersonatedBy ?? null,
      },
    };
  }

  /**
   * Updates an employee's role and immediately invalidates permission cache.
   */
  async updateMembershipRole(params: {
    tenantId: string;
    targetUserId: string;
    newRole: TenantRole;
    actorUserId: string;
    ip?: string | null;
  }) {
    const res = await this.pool.query<{ id: string; role: TenantRole; permission_version: number }>(
      `UPDATE memberships
          SET role = $1,
              permission_version = permission_version + 1
        WHERE tenant_id = $2 AND user_id = $3 AND deleted_at IS NULL
        RETURNING id, role, permission_version`,
      [params.newRole, params.tenantId, params.targetUserId],
    );

    const updated = res.rows[0];
    if (!updated) {
      return null;
    }

    await this.sessions.invalidateMembership(updated.id);
    await this.audit.record({
      actorType: 'tenant_user',
      actorId: params.actorUserId,
      tenantId: params.tenantId,
      action: 'membership.role_changed',
      targetType: 'membership',
      targetId: updated.id,
      afterState: { role: params.newRole, permission_version: updated.permission_version },
      ip: params.ip,
    });

    return updated;
  }

  /**
   * Deactivates an employee and immediately revokes all active sessions.
   */
  async deactivateMembership(params: {
    tenantId: string;
    targetUserId: string;
    actorUserId: string;
    ip?: string | null;
  }) {
    const res = await this.pool.query<{ id: string }>(
      `UPDATE memberships
          SET status = 'deactivated',
              deactivated_at = now(),
              permission_version = permission_version + 1
        WHERE tenant_id = $1 AND user_id = $2 AND deleted_at IS NULL
        RETURNING id`,
      [params.tenantId, params.targetUserId],
    );

    const membership = res.rows[0];
    if (!membership) {
      return false;
    }

    await this.sessions.revokeMembershipSessions(membership.id);
    await this.audit.record({
      actorType: 'tenant_user',
      actorId: params.actorUserId,
      tenantId: params.tenantId,
      action: 'membership.deactivated',
      targetType: 'membership',
      targetId: membership.id,
      ip: params.ip,
    });

    return true;
  }

  private async findUserByIdentifier(normalized: string, isEmail: boolean) {
    const { rows } = await this.pool.query<{
      id: string;
      name: string;
      email: string | null;
      phone_e164: string | null;
      status: string;
    }>(
      isEmail
        ? `SELECT id, name, email, phone_e164, status FROM users WHERE lower(email) = $1 AND deleted_at IS NULL`
        : `SELECT id, name, email, phone_e164, status FROM users WHERE phone_e164 = $1 AND deleted_at IS NULL`,
      [normalized],
    );
    return rows[0];
  }

  private async getUserMemberships(userId: string) {
    const { rows } = await this.pool.query<{
      id: string;
      tenant_id: string;
      tenant_name: string;
      tenant_status: string;
      role: TenantRole;
      permission_version: number;
    }>(
      `SELECT m.id, m.tenant_id, t.name AS tenant_name, t.status AS tenant_status, m.role, m.permission_version
         FROM memberships m
         JOIN tenants t ON t.id = m.tenant_id
        WHERE m.user_id = $1
          AND m.status = 'active'
          AND m.deleted_at IS NULL
          AND t.deleted_at IS NULL
        ORDER BY m.created_at ASC`,
      [userId],
    );
    return rows;
  }

  private async createSessionTokens(params: {
    userId: string;
    membership: { id: string; tenant_id: string; role: TenantRole; permission_version: number };
    ip?: string | null;
    userAgent?: string | null;
  }) {
    const sessionId = uuidv7();
    const refreshToken = generateOpaqueToken(32);
    const refreshHash = sha256Hex(refreshToken);

    await this.pool.query(
      `INSERT INTO tenant_sessions (id, tenant_id, user_id, membership_id, refresh_token_hash, expires_at, ip, user_agent)
       VALUES ($1, $2, $3, $4, $5, now() + interval '30 days', $6, $7)`,
      [
        sessionId,
        params.membership.tenant_id,
        params.userId,
        params.membership.id,
        refreshHash,
        params.ip ?? null,
        params.userAgent ?? null,
      ],
    );

    const accessToken = await this.tokens.signTenantAccessToken({
      sub: params.userId,
      tid: params.membership.tenant_id,
      mid: params.membership.id,
      sid: sessionId,
      role: params.membership.role,
      pv: params.membership.permission_version,
    });

    return { access_token: accessToken, refresh_token: refreshToken };
  }
}
