import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import argon2 from 'argon2';
import type { Db } from 'mongodb';
import type { MasterAuthContext } from '../auth/guards/master-auth.guard.js';
import { TokenService } from '../auth/token.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { normalizePhoneE164 } from '../common/crypto/crypto.utils.js';
import { decodeCursor, encodeCursor, parsePageLimit } from '../common/http/concurrency.utils.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { RealtimeBusService } from '../sync/realtime-bus.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type AuditLogDoc,
  type BusinessTypeDoc,
  type InvoiceDoc,
  type MembershipDoc,
  type MessageTemplateDoc,
  type NumberSequenceDoc,
  type PlanDoc,
  type SubscriptionDoc,
  type TenantDoc,
  type UserDoc,
} from '../db/collections.js';
import { MONGO_DB } from '../infra/infra.tokens.js';

@Injectable()
export class AdminTenantsService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(RealtimeBusService) private readonly bus: RealtimeBusService,
  ) {}

  async getOverview() {
    const [tenants, plans, subs] = await Promise.all([
      this.db.collection<TenantDoc>(COLLECTIONS.TENANTS).find({ deleted_at: null }).toArray(),
      this.db.collection<PlanDoc>(COLLECTIONS.PLANS).find({}).toArray(),
      this.db.collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS).find({}).toArray(),
    ]);

    const planMap = new Map(plans.map((p) => [p._id, p]));
    const activeCount = tenants.filter((t) => t.status === 'active').length;
    const trialCount = tenants.filter((t) => t.status === 'trial').length;
    const pastDueCount = tenants.filter((t) => t.status === 'past_due').length;
    const suspendedCount = tenants.filter((t) => t.status === 'suspended').length;

    const mrrMinor = tenants
      .filter((t) => t.status === 'active')
      .reduce((sum, t) => sum + (planMap.get(t.plan_id)?.price_monthly_minor ?? 0), 0);

    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const soonEnd = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const trialsEndingSoon = tenants.filter(
      (t) => t.status === 'trial' && t.trial_ends_at && t.trial_ends_at <= soonEnd,
    ).length;
    const newThisWeek = tenants.filter((t) => t.created_at >= weekAgo).length;

    const planMix = plans.map((p) => ({
      code: p.key,
      name: p.name,
      plan_key: p.key,
      plan_name: p.name,
      count: tenants.filter((t) => t.plan_id === p._id).length,
    }));

    const needsAttention = tenants
      .filter((t) => t.status === 'past_due' || t.status === 'suspended')
      .slice(0, 10)
      .map((t) => ({
        id: t._id,
        tenant_id: t._id,
        name: t.business_name,
        business_name: t.business_name,
        status: t.status,
        plan_name: planMap.get(t.plan_id)?.name ?? null,
        trial_ends_at: t.trial_ends_at?.toISOString() ?? null,
        reason: t.status === 'past_due' ? 'Payment past due' : 'Suspended',
      }));

    const metrics = {
      total_tenants: tenants.length,
      active_tenants: activeCount,
      trial_tenants: trialCount,
      past_due_tenants: pastDueCount,
      suspended_tenants: suspendedCount,
      trials_ending_soon: trialsEndingSoon,
      new_this_week: newThisWeek,
      mrr_minor: mrrMinor,
      failed_payments: 0,
      active_subscriptions: subs.filter((s) => s.status === 'active').length,
    };

    return {
      metrics,
      kpis: metrics,
      plan_mix: planMix,
      needs_attention: needsAttention,
    };
  }

  async listTenants(query: {
    q?: string;
    status?: string;
    plan?: string;
    type?: string;
    limit?: string;
    cursor?: string;
  }) {
    const limit = parsePageLimit(query.limit, 50, 100);
    const cursor = decodeCursor(query.cursor);
    const filter: Record<string, unknown> = { deleted_at: null };

    if (query.status) filter['status'] = query.status;
    if (query.type) filter['business_type_key'] = query.type;
    if (query.plan) {
      const p = await this.db
        .collection<PlanDoc>(COLLECTIONS.PLANS)
        .findOne({ $or: [{ key: query.plan }, { _id: query.plan }] });
      if (p) filter['plan_id'] = p._id;
    }
    if (query.q?.trim()) {
      const escaped = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter['business_name'] = { $regex: escaped, $options: 'i' };
    }
    if (cursor) {
      filter['$or'] = [
        { created_at: { $lt: new Date(cursor.ts) } },
        { created_at: new Date(cursor.ts), _id: { $lt: cursor.id } },
      ];
    }

    const docs = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .find(filter)
      .sort({ created_at: -1, _id: -1 })
      .limit(limit + 1)
      .toArray();

    const [plans, businessTypes] = await Promise.all([
      this.db.collection<PlanDoc>(COLLECTIONS.PLANS).find({}).toArray(),
      this.db.collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES).find({}).toArray(),
    ]);
    const planMap = new Map(plans.map((p) => [p._id, p]));
    const btMap = new Map(businessTypes.map((b) => [b.key, b]));

    const hasMore = docs.length > limit;
    const page = hasMore ? docs.slice(0, limit) : docs;
    const last = page[page.length - 1];

    const ownerIds = page.map((t) => t.owner_user_id);
    const tenantIds = page.map((t) => t._id);
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);

    const [owners, apptCounts, memberCounts] = await Promise.all([
      ownerIds.length
        ? this.db
            .collection<UserDoc>(COLLECTIONS.USERS)
            .find({ _id: { $in: ownerIds } })
            .toArray()
        : Promise.resolve([]),
      tenantIds.length
        ? this.db
            .collection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS)
            .aggregate<{ _id: string; count: number }>([
              { $match: { tenantId: { $in: tenantIds }, deleted_at: null, scheduled_at: { $gte: monthStart } } },
              { $group: { _id: '$tenantId', count: { $sum: 1 } } },
            ])
            .toArray()
        : Promise.resolve([]),
      tenantIds.length
        ? this.db
            .collection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS)
            .aggregate<{ _id: string; count: number }>([
              { $match: { tenantId: { $in: tenantIds }, deleted_at: null, status: 'active' } },
              { $group: { _id: '$tenantId', count: { $sum: 1 } } },
            ])
            .toArray()
        : Promise.resolve([]),
    ]);

    const ownerMap = new Map(owners.map((u) => [u._id, u]));
    const apptCountMap = new Map(apptCounts.map((r) => [r._id, r.count]));
    const memberCountMap = new Map(memberCounts.map((r) => [r._id, r.count]));

    return {
      items: page.map((t) => {
        const owner = ownerMap.get(t.owner_user_id);
        return {
          id: t._id,
          name: t.business_name,
          business_name: t.business_name,
          business_type_key: t.business_type_key,
          business_type_label: btMap.get(t.business_type_key as BusinessTypeDoc['key'])?.name ?? t.business_type_key,
          status: t.status,
          plan_id: t.plan_id,
          plan_key: planMap.get(t.plan_id)?.key ?? null,
          plan_name: planMap.get(t.plan_id)?.name ?? null,
          owner_name: owner?.name ?? 'Owner',
          owner_phone: owner?.phone ?? null,
          owner_email: owner?.email ?? null,
          monthly_appointments: apptCountMap.get(t._id) ?? 0,
          user_count: memberCountMap.get(t._id) ?? 0,
          timezone: t.timezone,
          currency: t.currency,
          created_at: t.created_at.toISOString(),
        };
      }),
      next_cursor: hasMore && last ? encodeCursor(last.created_at, last._id) : null,
    };
  }

  async createTenant(
    auth: MasterAuthContext,
    body: {
      business_name: string;
      business_type_key: string;
      owner_name: string;
      owner_email?: string;
      owner_phone?: string;
      owner_password?: string;
      plan_key?: string;
      country_code?: string;
      timezone?: string;
      currency?: string;
    },
    ip?: string,
  ) {
    const bt = await this.db
      .collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES)
      .findOne({ key: body.business_type_key as BusinessTypeDoc['key'] });
    if (!bt) {
      throw new BadRequestException({ code: 'validation_failed', message: 'Invalid business_type_key' });
    }

    const plan =
      (body.plan_key
        ? await this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ key: body.plan_key })
        : null) ??
      (await this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ is_default: true, is_active: true })) ??
      (await this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ is_active: true }));

    if (!plan) {
      throw new BadRequestException({ code: 'missing_plan', message: 'No plan available' });
    }

    const email = body.owner_email?.trim().toLowerCase() ?? null;
    const countryCode = body.country_code?.trim();
    const timezone = body.timezone?.trim();
    const currency = body.currency?.trim();
    if (!countryCode || !timezone || !currency) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'country_code, timezone, and currency are required',
      });
    }
    const phone = body.owner_phone ? normalizePhoneE164(body.owner_phone, countryCode) : null;
    if (!email && !phone) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'owner_email or owner_phone is required',
      });
    }

    const usersCol = this.db.collection<UserDoc>(COLLECTIONS.USERS);
    let user = await usersCol.findOne({
      $or: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
    });
    const now = new Date();
    if (!user) {
      const passwordHash = body.owner_password
        ? await argon2.hash(body.owner_password, { type: argon2.argon2id })
        : null;
      user = {
        _id: uuidv7(),
        name: body.owner_name.trim(),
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

    const tenantId = uuidv7();
    const trialEndsAt = new Date(now.getTime() + plan.trial_days * 24 * 60 * 60 * 1000);
    const tenantDoc: TenantDoc = {
      _id: tenantId,
      business_name: body.business_name.trim(),
      business_type_key: bt.key,
      card_prefix: bt.card_prefix,
      country_code: countryCode,
      timezone,
      currency,
      phone,
      address: null,
      whatsapp_app: 'whatsapp',
      status: 'active',
      plan_id: plan._id,
      trial_ends_at: trialEndsAt,
      owner_user_id: user._id,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    };
    await this.db.collection<TenantDoc>(COLLECTIONS.TENANTS).insertOne(tenantDoc);

    await this.db.collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS).insertOne({
      _id: uuidv7(),
      tenantId,
      plan_id: plan._id,
      status: 'active',
      gateway: 'manual',
      gateway_subscription_id: null,
      current_period_start: now,
      current_period_end: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      grace_ends_at: null,
      cancel_at_period_end: false,
      created_at: now,
      updated_at: now,
    });

    await this.db.collection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS).insertOne({
      _id: uuidv7(),
      tenantId,
      user_id: user._id,
      role: 'owner',
      status: 'active',
      notification_prefs: { digest_enabled: true, digest_hour: 18, assigned_only: false },
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    for (const [key, tmplBody] of Object.entries(bt.default_templates) as Array<
      [keyof typeof bt.default_templates, string]
    >) {
      await this.db.collection<MessageTemplateDoc>(COLLECTIONS.MESSAGE_TEMPLATES).insertOne({
        _id: uuidv7(),
        tenantId,
        key,
        body: tmplBody,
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
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.created',
      targetType: 'tenant',
      targetId: tenantId,
      afterState: { business_name: tenantDoc.business_name, plan_key: plan.key },
      ip,
    });

    return {
      id: tenantDoc._id,
      business_name: tenantDoc.business_name,
      business_type_key: tenantDoc.business_type_key,
      status: tenantDoc.status,
      plan_id: tenantDoc.plan_id,
      owner_user_id: user._id,
    };
  }

  async getTenantDetail(tenantId: string) {
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: tenantId, deleted_at: null });
    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }

    const [plan, sub, { limits, usage }, memberships, invoices, auditTrail] = await Promise.all([
      this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ _id: tenant.plan_id }),
      this.db.collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS).findOne({ tenantId }),
      this.planLimits.getLimitsAndUsage(tenantId),
      this.db
        .collection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS)
        .find({ tenantId, deleted_at: null })
        .toArray(),
      this.db
        .collection<InvoiceDoc>(COLLECTIONS.INVOICES)
        .find({ tenantId })
        .sort({ issued_at: -1 })
        .limit(20)
        .toArray(),
      this.db
        .collection<AuditLogDoc>(COLLECTIONS.AUDIT_LOG)
        .find({ tenantId })
        .sort({ created_at: -1 })
        .limit(50)
        .toArray(),
    ]);

    const userIds = memberships.map((m) => m.user_id);
    const users = userIds.length
      ? await this.db.collection<UserDoc>(COLLECTIONS.USERS).find({ _id: { $in: userIds } }).toArray()
      : [];
    const userMap = new Map(users.map((u) => [u._id, u]));

    return {
      tenant: {
        id: tenant._id,
        business_name: tenant.business_name,
        business_type_key: tenant.business_type_key,
        status: tenant.status,
        timezone: tenant.timezone,
        currency: tenant.currency,
        phone: tenant.phone,
        trial_ends_at: tenant.trial_ends_at?.toISOString() ?? null,
        created_at: tenant.created_at.toISOString(),
        version: tenant.version,
      },
      plan,
      subscription: sub,
      limits,
      usage,
      users: memberships.map((m) => ({
        id: m._id,
        user_id: m.user_id,
        name: userMap.get(m.user_id)?.name ?? 'User',
        email: userMap.get(m.user_id)?.email ?? null,
        phone: userMap.get(m.user_id)?.phone ?? null,
        role: m.role,
        status: m.status,
      })),
      invoices,
      audit_trail: auditTrail,
    };
  }

  async updateTenant(
    auth: MasterAuthContext,
    tenantId: string,
    body: { plan_id?: string; plan_key?: string; business_name?: string; status?: TenantDoc['status'] },
    ip?: string,
  ) {
    const col = this.db.collection<TenantDoc>(COLLECTIONS.TENANTS);
    const current = await col.findOne({ _id: tenantId, deleted_at: null });
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }

    const updates: Partial<TenantDoc> = { updated_at: new Date() };
    if (body.business_name !== undefined) updates.business_name = body.business_name.trim();
    if (body.status !== undefined) updates.status = body.status;

    let nextPlanId: string | undefined;
    if (body.plan_id || body.plan_key) {
      const plan = await this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne(
        body.plan_id ? { _id: body.plan_id } : { key: body.plan_key },
      );
      if (!plan) {
        throw new BadRequestException({ code: 'validation_failed', message: 'Plan not found' });
      }
      nextPlanId = plan._id;
      updates.plan_id = plan._id;
    }

    const updated = await col.findOneAndUpdate(
      { _id: tenantId, deleted_at: null },
      { $set: updates, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );

    if (nextPlanId || body.status) {
      await this.db.collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS).updateOne(
        { tenantId },
        {
          $set: {
            ...(nextPlanId ? { plan_id: nextPlanId } : {}),
            ...(body.status ? { status: body.status } : {}),
            updated_at: new Date(),
          },
        },
      );
    }

    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.updated',
      targetType: 'tenant',
      targetId: tenantId,
      beforeState: { plan_id: current.plan_id, status: current.status },
      afterState: { plan_id: updated?.plan_id, status: updated?.status },
      ip,
    });

    this.bus.emitTenant(tenantId, { type: 'tenant.changed', entity_id: tenantId });
    this.bus.emitMaster({ type: 'tenant.changed', tenant_id: tenantId });

    return {
      id: updated!._id,
      business_name: updated!.business_name,
      status: updated!.status,
      plan_id: updated!.plan_id,
      version: updated!.version,
    };
  }

  async suspendTenant(auth: MasterAuthContext, tenantId: string, reason: string, ip?: string) {
    const col = this.db.collection<TenantDoc>(COLLECTIONS.TENANTS);
    const current = await col.findOne({ _id: tenantId, deleted_at: null });
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }
    const now = new Date();
    const updated = await col.findOneAndUpdate(
      { _id: tenantId, deleted_at: null },
      { $set: { status: 'suspended', updated_at: now }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    await this.db
      .collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS)
      .updateOne({ tenantId }, { $set: { status: 'suspended', updated_at: now } });

    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.suspended',
      targetType: 'tenant',
      targetId: tenantId,
      beforeState: { status: current.status },
      afterState: { status: 'suspended' },
      metadata: { reason },
      ip,
    });

    this.bus.emitTenant(tenantId, { type: 'tenant.changed', entity_id: tenantId });
    this.bus.emitMaster({ type: 'tenant.changed', tenant_id: tenantId });

    return { id: updated!._id, status: updated!.status };
  }

  async reactivateTenant(auth: MasterAuthContext, tenantId: string, ip?: string) {
    const col = this.db.collection<TenantDoc>(COLLECTIONS.TENANTS);
    const current = await col.findOne({ _id: tenantId, deleted_at: null });
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }
    const now = new Date();
    const updated = await col.findOneAndUpdate(
      { _id: tenantId, deleted_at: null },
      { $set: { status: 'active', updated_at: now }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    await this.db
      .collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS)
      .updateOne({ tenantId }, { $set: { status: 'active', updated_at: now } });

    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.reactivated',
      targetType: 'tenant',
      targetId: tenantId,
      beforeState: { status: current.status },
      afterState: { status: 'active' },
      ip,
    });

    this.bus.emitTenant(tenantId, { type: 'tenant.changed', entity_id: tenantId });
    this.bus.emitMaster({ type: 'tenant.changed', tenant_id: tenantId });

    return { id: updated!._id, status: updated!.status };
  }

  async extendTrial(auth: MasterAuthContext, tenantId: string, days: number, ip?: string) {
    const col = this.db.collection<TenantDoc>(COLLECTIONS.TENANTS);
    const current = await col.findOne({ _id: tenantId, deleted_at: null });
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }
    const base = current.trial_ends_at && current.trial_ends_at > new Date()
      ? current.trial_ends_at
      : new Date();
    const nextEnd = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);

    const updated = await col.findOneAndUpdate(
      { _id: tenantId, deleted_at: null },
      { $set: { trial_ends_at: nextEnd, updated_at: new Date() }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );

    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.trial_extended',
      targetType: 'tenant',
      targetId: tenantId,
      metadata: { days, next_trial_ends_at: nextEnd.toISOString() },
      ip,
    });

    return { id: updated!._id, trial_ends_at: nextEnd.toISOString() };
  }

  async impersonate(auth: MasterAuthContext, tenantId: string, reason: string, ip?: string) {
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: tenantId, deleted_at: null });
    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }

    const access_token = await this.tokens.signTenantAccessToken({
      sub: tenant.owner_user_id,
      tenant_id: tenantId,
      role: 'owner',
      impersonated_by: auth.userId,
    });

    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.impersonated',
      targetType: 'tenant',
      targetId: tenantId,
      metadata: { reason, read_only: true, expires_at: expiresAt.toISOString() },
      ip,
    });

    return {
      access_token,
      tenant_id: tenantId,
      read_only: true,
      expires_at: expiresAt.toISOString(),
    };
  }

  async addNote(auth: MasterAuthContext, tenantId: string, note: string, ip?: string) {
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: tenantId, deleted_at: null });
    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.note_added',
      targetType: 'tenant',
      targetId: tenantId,
      metadata: { note: note.trim() },
      ip,
    });
    return { ok: true };
  }

  async resetUserAccess(
    auth: MasterAuthContext,
    tenantId: string,
    userId: string,
    ip?: string,
  ) {
    const membership = await this.db
      .collection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS)
      .findOne({ tenantId, user_id: userId, deleted_at: null });
    if (!membership) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant user not found' });
    }
    await this.db
      .collection<UserDoc>(COLLECTIONS.USERS)
      .updateOne(
        { _id: userId },
        { $set: { failed_attempts: 0, locked_until: null, updated_at: new Date() } },
      );
    await this.tokens.revokeAllForSubject('tenant', userId);
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.user_access_reset',
      targetType: 'user',
      targetId: userId,
      ip,
    });
    return { ok: true };
  }

  async softDeleteTenant(auth: MasterAuthContext, tenantId: string, ip?: string) {
    const col = this.db.collection<TenantDoc>(COLLECTIONS.TENANTS);
    const current = await col.findOne({ _id: tenantId, deleted_at: null });
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }
    await col.updateOne(
      { _id: tenantId },
      { $set: { deleted_at: new Date(), status: 'cancelled', updated_at: new Date() } },
    );
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId,
      action: 'admin.tenant.deleted',
      targetType: 'tenant',
      targetId: tenantId,
      ip,
    });
    return { deleted: true };
  }

  async ensureNoDuplicate(email?: string) {
    if (!email) return;
    const exists = await this.db
      .collection<UserDoc>(COLLECTIONS.USERS)
      .findOne({ email: email.toLowerCase() });
    if (exists) {
      throw new ConflictException({ code: 'duplicate_email', message: 'Email already exists' });
    }
  }
}
