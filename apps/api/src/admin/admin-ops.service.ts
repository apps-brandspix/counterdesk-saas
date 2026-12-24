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
import { uuidv7 } from '../common/utils/uuid-v7.js';
import {
  COLLECTIONS,
  type AuditLogDoc,
  type BusinessTypeDoc,
  type InvoiceDoc,
  type PlanDoc,
  type PlatformAppearanceDoc,
  type PlatformRole,
  type PlatformSecurityDoc,
  type PlatformUserDoc,
  type SubscriptionDoc,
  type ThemePresetKey,
  type WebhookEventDoc,
} from '../db/collections.js';
import { MONGO_DB } from '../infra/infra.tokens.js';

@Injectable()
export class AdminOpsService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(TokenService) private readonly tokens: TokenService,
  ) {}

  async listPlans() {
    const items = await this.db
      .collection<PlanDoc>(COLLECTIONS.PLANS)
      .find({})
      .sort({ price_monthly_minor: 1 })
      .toArray();
    return { items };
  }

  async createPlan(
    auth: MasterAuthContext,
    body: {
      key: string;
      name: string;
      price_monthly_minor: number | null;
      currency?: string;
      trial_days?: number;
      limits: {
        max_users: number | null;
        max_appointments_per_month: number | null;
        max_open_cards: number | null;
      };
      features?: Record<string, boolean>;
    },
    ip?: string,
  ) {
    const now = new Date();
    const doc: PlanDoc = {
      _id: uuidv7(),
      key: body.key.trim().toLowerCase(),
      name: body.name.trim(),
      price_monthly_minor: body.price_monthly_minor,
      currency: body.currency ?? 'INR',
      trial_days: body.trial_days ?? 14,
      limits: body.limits,
      features: body.features ?? {},
      is_active: true,
      created_at: now,
      updated_at: now,
    };
    await this.db.collection<PlanDoc>(COLLECTIONS.PLANS).insertOne(doc);
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.plan.created',
      targetType: 'plan',
      targetId: doc._id,
      afterState: { key: doc.key, limits: doc.limits },
      ip,
    });
    return doc;
  }

  async updatePlan(
    auth: MasterAuthContext,
    planId: string,
    body: {
      name?: string;
      price_monthly_minor?: number | null;
      trial_days?: number;
      is_active?: boolean;
      limits?: {
        max_users?: number | null;
        max_appointments_per_month?: number | null;
        max_open_cards?: number | null;
      };
      features?: Record<string, boolean>;
    },
    ip?: string,
  ) {
    const col = this.db.collection<PlanDoc>(COLLECTIONS.PLANS);
    const current = await col.findOne({ _id: planId });
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Plan not found' });
    }
    const nextLimits = { ...current.limits, ...(body.limits ?? {}) };
    const updated = await col.findOneAndUpdate(
      { _id: planId },
      {
        $set: {
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.price_monthly_minor !== undefined
            ? { price_monthly_minor: body.price_monthly_minor }
            : {}),
          ...(body.trial_days !== undefined ? { trial_days: body.trial_days } : {}),
          ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
          ...(body.features !== undefined ? { features: body.features } : {}),
          limits: nextLimits,
          updated_at: new Date(),
        },
      },
      { returnDocument: 'after' },
    );

    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.plan.updated',
      targetType: 'plan',
      targetId: planId,
      beforeState: { price_monthly_minor: current.price_monthly_minor, limits: current.limits },
      afterState: { price_monthly_minor: updated?.price_monthly_minor, limits: updated?.limits },
      ip,
    });
    return updated;
  }

  async listSubscriptions() {
    const items = await this.db
      .collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS)
      .find({})
      .sort({ created_at: -1 })
      .limit(100)
      .toArray();
    return { items };
  }

  async listInvoices() {
    const items = await this.db
      .collection<InvoiceDoc>(COLLECTIONS.INVOICES)
      .find({})
      .sort({ issued_at: -1 })
      .limit(100)
      .toArray();
    return { items };
  }

  async refundInvoice(
    auth: MasterAuthContext,
    invoiceId: string,
    body: { amount_minor: number; reason: string },
    ip?: string,
  ) {
    const col = this.db.collection<InvoiceDoc>(COLLECTIONS.INVOICES);
    const invoice = await col.findOne({ _id: invoiceId });
    if (!invoice) {
      throw new NotFoundException({ code: 'not_found', message: 'Invoice not found' });
    }
    const maxRefundable = invoice.total_minor - invoice.refunded_minor;
    if (body.amount_minor <= 0 || body.amount_minor > maxRefundable) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: `Refund amount must be between 1 and ${maxRefundable}`,
      });
    }
    const nextRefunded = invoice.refunded_minor + body.amount_minor;
    const nextStatus = nextRefunded >= invoice.total_minor ? 'refunded' : invoice.status;
    const updated = await col.findOneAndUpdate(
      { _id: invoiceId },
      { $set: { refunded_minor: nextRefunded, status: nextStatus, updated_at: new Date() } },
      { returnDocument: 'after' },
    );

    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      tenantId: invoice.tenantId,
      action: 'admin.invoice.refunded',
      targetType: 'invoice',
      targetId: invoiceId,
      metadata: { amount_minor: body.amount_minor, reason: body.reason },
      ip,
    });

    return updated;
  }

  async listCoupons() {
    const items = await this.db.collection('coupons').find({}).toArray();
    return { items };
  }

  async createCoupon(
    auth: MasterAuthContext,
    body: { code: string; percent_off?: number; amount_off_minor?: number },
    ip?: string,
  ) {
    const doc = {
      _id: uuidv7(),
      code: body.code.trim().toUpperCase(),
      percent_off: body.percent_off ?? null,
      amount_off_minor: body.amount_off_minor ?? null,
      is_active: true,
      created_at: new Date(),
    };
    await this.db.collection<{ _id: string } & Record<string, unknown>>('coupons').insertOne(doc);
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.coupon.created',
      targetType: 'coupon',
      targetId: doc._id,
      afterState: { code: doc.code },
      ip,
    });
    return doc;
  }

  async listWebhooks() {
    const items = await this.db
      .collection<WebhookEventDoc>(COLLECTIONS.WEBHOOK_EVENTS)
      .find({})
      .sort({ created_at: -1 })
      .limit(100)
      .toArray();
    return { items };
  }

  async getAppearance() {
    const doc = await this.db
      .collection<PlatformAppearanceDoc>(COLLECTIONS.PLATFORM_SETTINGS)
      .findOne({ _id: 'appearance' });
    return { theme_key: doc?.theme_key ?? ('royal_navy' as ThemePresetKey) };
  }

  async updateAppearance(auth: MasterAuthContext, themeKey: ThemePresetKey, ip?: string) {
    const col = this.db.collection<PlatformAppearanceDoc>(COLLECTIONS.PLATFORM_SETTINGS);
    const prev = await col.findOne({ _id: 'appearance' });
    const now = new Date();
    await col.updateOne(
      { _id: 'appearance' },
      {
        $set: {
          theme_key: themeKey,
          updated_at: now,
          updated_by: auth.userId,
        },
      },
      { upsert: true },
    );
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.appearance.updated',
      targetType: 'platform_settings',
      targetId: 'appearance',
      beforeState: { theme_key: prev?.theme_key ?? 'royal_navy' },
      afterState: { theme_key: themeKey },
      ip,
    });
    return { theme_key: themeKey };
  }

  async getSecuritySettings() {
    const doc = await this.db
      .collection<PlatformSecurityDoc>(COLLECTIONS.PLATFORM_SETTINGS)
      .findOne({ _id: 'security' });
    return { master_otp_required: doc?.master_otp_required ?? true };
  }

  async updateSecuritySettings(
    auth: MasterAuthContext,
    masterOtpRequired: boolean,
    ip?: string,
  ) {
    const col = this.db.collection<PlatformSecurityDoc>(COLLECTIONS.PLATFORM_SETTINGS);
    const prev = await col.findOne({ _id: 'security' });
    await col.updateOne(
      { _id: 'security' },
      {
        $set: {
          master_otp_required: masterOtpRequired,
          updated_at: new Date(),
          updated_by: auth.userId,
        },
      },
      { upsert: true },
    );
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.security.updated',
      targetType: 'platform_settings',
      targetId: 'security',
      beforeState: { master_otp_required: prev?.master_otp_required ?? true },
      afterState: { master_otp_required: masterOtpRequired },
      ip,
    });
    return { master_otp_required: masterOtpRequired };
  }

  async listBusinessTypes() {
    const items = await this.db.collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES).find({}).toArray();
    return { items };
  }

  async updateBusinessType(
    auth: MasterAuthContext,
    id: string,
    body: Partial<Pick<BusinessTypeDoc, 'name' | 'practitioner_label' | 'card_label' | 'search_hint'>>,
    ip?: string,
  ) {
    const updated = await this.db
      .collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES)
      .findOneAndUpdate(
        { _id: id },
        { $set: { ...body, updated_at: new Date() } },
        { returnDocument: 'after' },
      );
    if (!updated) {
      throw new NotFoundException({ code: 'not_found', message: 'Business type not found' });
    }
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.business_type.updated',
      targetType: 'business_type',
      targetId: id,
      afterState: body as Record<string, unknown>,
      ip,
    });
    return updated;
  }

  async listFeatureFlags() {
    const items = await this.db.collection(COLLECTIONS.FEATURE_FLAGS).find({}).toArray();
    return { items };
  }

  async upsertFeatureFlag(
    auth: MasterAuthContext,
    body: { key: string; enabled: boolean; description?: string },
    ip?: string,
  ) {
    const now = new Date();
    await this.db.collection(COLLECTIONS.FEATURE_FLAGS).updateOne(
      { key: body.key.trim() },
      {
        $set: { enabled: body.enabled, description: body.description ?? '', updated_at: now },
        $setOnInsert: { _id: uuidv7(), key: body.key.trim(), created_at: now },
      },
      { upsert: true },
    );
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.feature_flag.upserted',
      targetType: 'feature_flag',
      targetId: body.key.trim(),
      afterState: body,
      ip,
    });
    return { ok: true };
  }

  async listAnnouncements() {
    const items = await this.db
      .collection(COLLECTIONS.ANNOUNCEMENTS)
      .find({})
      .sort({ created_at: -1 })
      .toArray();
    return { items };
  }

  async createAnnouncement(
    auth: MasterAuthContext,
    body: { title: string; body: string; is_active?: boolean },
    ip?: string,
  ) {
    const doc = {
      _id: uuidv7(),
      title: body.title.trim(),
      body: body.body.trim(),
      is_active: body.is_active ?? true,
      created_by: auth.userId,
      created_at: new Date(),
    };
    await this.db
      .collection<{ _id: string } & Record<string, unknown>>(COLLECTIONS.ANNOUNCEMENTS)
      .insertOne(doc);
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.announcement.created',
      targetType: 'announcement',
      targetId: doc._id,
      ip,
    });
    return doc;
  }

  async listPlatformUsers() {
    const users = await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .find({})
      .sort({ created_at: -1 })
      .toArray();
    return {
      items: users.map((u) => ({
        id: u._id,
        email: u.email,
        name: u.name,
        role: u.role,
        totp_enabled: u.totp_enabled,
        mfa_required: u.mfa_required ?? true,
        is_active: u.is_active,
        created_at: u.created_at.toISOString(),
      })),
    };
  }

  async createPlatformUser(
    auth: MasterAuthContext,
    body: { email: string; name: string; role: PlatformRole; password: string },
    ip?: string,
  ) {
    const email = body.email.trim().toLowerCase();
    const existing = await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .findOne({ email });
    if (existing) {
      throw new ConflictException({ code: 'duplicate_email', message: 'Platform user exists' });
    }
    const now = new Date();
    const passwordHash = await argon2.hash(body.password, { type: argon2.argon2id });
    const doc: PlatformUserDoc = {
      _id: uuidv7(),
      email,
      name: body.name.trim(),
      role: body.role,
      password_hash: passwordHash,
      totp_secret: null,
      totp_enabled: false,
      mfa_required: true,
      failed_attempts: 0,
      locked_until: null,
      is_active: true,
      created_at: now,
      updated_at: now,
    };
    await this.db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS).insertOne(doc);
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'admin.platform_user.created',
      targetType: 'platform_user',
      targetId: doc._id,
      afterState: { email: doc.email, role: doc.role },
      ip,
    });
    return {
      id: doc._id,
      email: doc.email,
      name: doc.name,
      role: doc.role,
      totp_enabled: doc.totp_enabled,
      mfa_required: doc.mfa_required ?? true,
      is_active: doc.is_active,
    };
  }

  async updatePlatformUser(
    auth: MasterAuthContext,
    userId: string,
    body: { role?: PlatformRole; is_active?: boolean; reset_mfa?: boolean; mfa_required?: boolean },
    ip?: string,
  ) {
    if (userId === auth.userId && body.is_active === false) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'You cannot deactivate your own active account',
      });
    }
    const col = this.db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS);
    const existing = await col.findOne({ _id: userId });
    if (!existing) {
      throw new NotFoundException({ code: 'not_found', message: 'Platform user not found' });
    }
    const updates: Record<string, unknown> = { updated_at: new Date() };
    if (body.role !== undefined) updates['role'] = body.role;
    if (body.is_active !== undefined) updates['is_active'] = body.is_active;
    if (body.mfa_required !== undefined) updates['mfa_required'] = body.mfa_required;
    if (body.reset_mfa) {
      updates['totp_enabled'] = false;
      updates['totp_secret'] = null;
      updates['mfa_recovery_hashes'] = [];
    }

    const updated = await col.findOneAndUpdate(
      { _id: userId },
      { $set: updates },
      { returnDocument: 'after' },
    );

    if (
      body.is_active === false ||
      body.reset_mfa ||
      (body.mfa_required === true && !existing.totp_enabled)
    ) {
      await this.tokens.revokeAllForSubject('master', userId);
    }

    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action:
        body.mfa_required !== undefined && body.mfa_required !== (existing.mfa_required ?? true)
          ? 'admin.platform_user.mfa_toggled'
          : 'admin.platform_user.updated',
      targetType: 'platform_user',
      targetId: userId,
      beforeState: {
        role: existing.role,
        is_active: existing.is_active,
        totp_enabled: existing.totp_enabled,
        mfa_required: existing.mfa_required ?? true,
      },
      afterState: {
        role: updated?.role,
        is_active: updated?.is_active,
        totp_enabled: updated?.totp_enabled,
        mfa_required: updated?.mfa_required ?? true,
      },
      ip,
    });

    return {
      id: updated?._id ?? userId,
      email: updated?.email ?? existing.email,
      name: updated?.name ?? existing.name,
      role: updated?.role ?? existing.role,
      totp_enabled: updated?.totp_enabled ?? existing.totp_enabled,
      mfa_required: updated?.mfa_required ?? (existing.mfa_required ?? true),
      is_active: updated?.is_active ?? existing.is_active,
    };
  }

  async listAuditLog(query: { tenant_id?: string; actor_id?: string; action?: string }) {
    const filter: Record<string, unknown> = {};
    if (query.tenant_id) filter['tenantId'] = query.tenant_id;
    if (query.actor_id) filter['actor_id'] = query.actor_id;
    if (query.action) filter['action'] = query.action;

    const items = await this.db
      .collection<AuditLogDoc>(COLLECTIONS.AUDIT_LOG)
      .find(filter)
      .sort({ created_at: -1 })
      .limit(100)
      .toArray();
    return {
      items: items.map((a) => ({
        id: a._id,
        actor_type: a.actor_type,
        actor_id: a.actor_id,
        tenant_id: a.tenantId,
        action: a.action,
        target_type: a.target_type,
        target_id: a.target_id,
        before_state: a.before_state,
        after_state: a.after_state,
        metadata: a.metadata,
        ip: a.ip,
        created_at: a.created_at.toISOString(),
      })),
    };
  }
}
