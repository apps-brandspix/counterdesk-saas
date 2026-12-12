import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import argon2 from 'argon2';
import type { Pool } from 'pg';
import type { PlatformRole } from '@counterdesk/contracts/permissions';
import { SessionCacheService } from '../auth/session-cache.service.js';
import { issueSequentialGstInvoice } from '../billing/gst-invoice.utils.js';
import { WebhookProcessorService } from '../billing/webhook-processor.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import type { AppEnv } from '../config/env.schema.js';
import { PG_POOL } from '../infra/infra.tokens.js';

@Injectable()
export class AdminOpsService {
  private readonly defaultTaxBps: number;

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(ConfigService) config: ConfigService<AppEnv, true>,
    @Inject(SessionCacheService) private readonly sessionCache: SessionCacheService,
    @Inject(WebhookProcessorService) private readonly webhooks: WebhookProcessorService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {
    this.defaultTaxBps = config.get('GST_TAX_RATE_BPS', { infer: true });
  }

  // Plans
  async listPlans() {
    const { rows } = await this.pool.query(
      'SELECT * FROM plans WHERE deleted_at IS NULL ORDER BY price_monthly_minor ASC',
    );
    return {
      items: rows.map((r) => ({
        ...r,
        price_monthly_minor: Number((r as { price_monthly_minor: string }).price_monthly_minor),
        price_yearly_minor: Number((r as { price_yearly_minor: string }).price_yearly_minor),
      })),
    };
  }

  async createPlan(params: {
    actorId: string;
    ip?: string | null;
    body: {
      code: string;
      name: string;
      price_monthly_minor: number;
      price_yearly_minor: number;
      currency: string;
      trial_days: number;
      limits: Record<string, unknown>;
      features: Record<string, unknown>;
    };
  }) {
    const { rows } = await this.pool.query(
      `INSERT INTO plans (id, code, name, price_monthly_minor, price_yearly_minor, currency, trial_days, limits, features)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
       RETURNING *`,
      [
        uuidv7(),
        params.body.code.trim().toLowerCase(),
        params.body.name.trim(),
        params.body.price_monthly_minor,
        params.body.price_yearly_minor,
        params.body.currency,
        params.body.trial_days,
        JSON.stringify(params.body.limits),
        JSON.stringify(params.body.features),
      ],
    );

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      action: 'plan.created',
      targetType: 'plan',
      targetId: (rows[0] as { id: string }).id,
      afterState: params.body,
      ip: params.ip,
    });
    return rows[0]!;
  }

  async updatePlan(params: {
    planId: string;
    actorId: string;
    ip?: string | null;
    body: {
      name?: string;
      price_monthly_minor?: number;
      price_yearly_minor?: number;
      trial_days?: number;
      limits?: Record<string, unknown>;
      features?: Record<string, unknown>;
      active?: boolean;
    };
  }) {
    const before = await this.pool.query('SELECT * FROM plans WHERE id = $1', [params.planId]);
    const cur = before.rows[0] as Record<string, unknown> | undefined;
    if (!cur) {
      throw new NotFoundException({ code: 'not_found', message: 'Plan not found' });
    }

    const updated = await this.pool.query(
      `UPDATE plans
          SET name = COALESCE($1, name),
              price_monthly_minor = COALESCE($2, price_monthly_minor),
              price_yearly_minor = COALESCE($3, price_yearly_minor),
              trial_days = COALESCE($4, trial_days),
              limits = COALESCE($5::jsonb, limits),
              features = COALESCE($6::jsonb, features),
              active = COALESCE($7, active),
              version = version + 1
        WHERE id = $8
        RETURNING *`,
      [
        params.body.name ?? null,
        params.body.price_monthly_minor ?? null,
        params.body.price_yearly_minor ?? null,
        params.body.trial_days ?? null,
        params.body.limits ? JSON.stringify(params.body.limits) : null,
        params.body.features ? JSON.stringify(params.body.features) : null,
        params.body.active ?? null,
        params.planId,
      ],
    );

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      action: 'plan.updated',
      targetType: 'plan',
      targetId: params.planId,
      beforeState: { limits: cur['limits'], price_monthly_minor: cur['price_monthly_minor'] },
      afterState: params.body as Record<string, unknown>,
      ip: params.ip,
    });

    const row = updated.rows[0] as Record<string, unknown>;
    return {
      ...row,
      price_monthly_minor: Number(row['price_monthly_minor']),
      price_yearly_minor: Number(row['price_yearly_minor']),
    };
  }

  // Subscriptions & Billing
  async listSubscriptions() {
    const { rows } = await this.pool.query(
      `SELECT s.*, t.name AS tenant_name, p.code AS plan_code, p.name AS plan_name
         FROM subscriptions s
         JOIN tenants t ON t.id = s.tenant_id
         JOIN plans p ON p.id = s.plan_id
        WHERE t.deleted_at IS NULL
        ORDER BY s.updated_at DESC
        LIMIT 100`,
    );
    return { items: rows };
  }

  async updateSubscription(params: {
    subscriptionId: string;
    actorId: string;
    ip?: string | null;
    body: { plan_id?: string; status?: string };
  }) {
    const before = await this.pool.query<{ tenant_id: string; plan_id: string; status: string }>(
      'SELECT tenant_id, plan_id, status FROM subscriptions WHERE id = $1',
      [params.subscriptionId],
    );
    const cur = before.rows[0];
    if (!cur) {
      throw new NotFoundException({ code: 'not_found', message: 'Subscription not found' });
    }

    const updated = await this.pool.query(
      `UPDATE subscriptions
          SET plan_id = COALESCE($1, plan_id),
              status = COALESCE($2, status),
              version = version + 1
        WHERE id = $3
        RETURNING *`,
      [params.body.plan_id ?? null, params.body.status ?? null, params.subscriptionId],
    );

    if (params.body.status) {
      await this.pool.query('UPDATE tenants SET status = $1 WHERE id = $2', [
        params.body.status,
        cur.tenant_id,
      ]);
      const mems = await this.pool.query<{ id: string }>(
        'SELECT id FROM memberships WHERE tenant_id = $1 AND deleted_at IS NULL',
        [cur.tenant_id],
      );
      for (const m of mems.rows) {
        await this.sessionCache.invalidateMembership(m.id);
      }
    }

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: cur.tenant_id,
      action: 'subscription.overridden',
      targetType: 'subscription',
      targetId: params.subscriptionId,
      beforeState: cur,
      afterState: params.body,
      ip: params.ip,
    });

    return updated.rows[0]!;
  }

  async listInvoices() {
    const { rows } = await this.pool.query(
      `SELECT i.*, t.name AS tenant_name
         FROM invoices i
         JOIN tenants t ON t.id = i.tenant_id
        ORDER BY i.created_at DESC
        LIMIT 100`,
    );
    return {
      items: rows.map((r) => ({
        ...r,
        subtotal_minor: Number((r as { subtotal_minor: string }).subtotal_minor),
        tax_minor: Number((r as { tax_minor: string }).tax_minor),
        total_minor: Number((r as { total_minor: string }).total_minor),
      })),
    };
  }

  async recordOfflineInvoice(params: {
    actorId: string;
    ip?: string | null;
    body: { tenant_id: string; amount_minor: number; reference: string; plan_name?: string };
  }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const subRes = await client.query<{ id: string; currency: string }>(
        `SELECT s.id, t.currency
           FROM subscriptions s
           JOIN tenants t ON t.id = s.tenant_id
          WHERE s.tenant_id = $1`,
        [params.body.tenant_id],
      );
      const sub = subRes.rows[0];
      if (!sub) {
        throw new NotFoundException({ code: 'not_found', message: 'Subscription not found' });
      }

      const invoice = await issueSequentialGstInvoice(client, {
        tenantId: params.body.tenant_id,
        subscriptionId: sub.id,
        subtotalMinor: params.body.amount_minor,
        discountMinor: 0,
        taxRateBps: this.defaultTaxBps,
        currency: sub.currency,
        gateway: 'offline',
        planName: params.body.plan_name ?? 'Manual Subscription',
      });

      const totalPaid = Number((invoice as { total_minor: string }).total_minor);
      await client.query(
        `INSERT INTO subscription_payments (
          id, tenant_id, subscription_id, invoice_id, gateway, amount_minor, currency, status, offline_reference, recorded_by_platform_user_id, paid_at
        ) VALUES ($1, $2, $3, $4, 'offline', $5, $6, 'captured', $7, $8, now())`,
        [
          uuidv7(),
          params.body.tenant_id,
          sub.id,
          (invoice as { id: string }).id,
          totalPaid,
          sub.currency,
          params.body.reference,
          params.actorId,
        ],
      );

      await this.audit.record(
        {
          actorType: 'platform_user',
          actorId: params.actorId,
          tenantId: params.body.tenant_id,
          action: 'billing.offline_invoice_recorded',
          targetType: 'invoice',
          targetId: (invoice as { id: string }).id,
          afterState: { total_minor: totalPaid, reference: params.body.reference },
          ip: params.ip,
        },
        client,
      );

      await client.query('COMMIT');
      return invoice;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async refundInvoice(params: {
    invoiceId: string;
    amountMinor: number;
    reason: string;
    actorId: string;
    ip?: string | null;
  }) {
    const payRes = await this.pool.query<{
      id: string;
      tenant_id: string;
      amount_minor: string;
    }>('SELECT id, tenant_id, amount_minor FROM subscription_payments WHERE invoice_id = $1 LIMIT 1', [
      params.invoiceId,
    ]);
    const pay = payRes.rows[0];
    if (!pay) {
      throw new NotFoundException({ code: 'not_found', message: 'Payment for invoice not found' });
    }
    if (params.amountMinor > Number(pay.amount_minor)) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Refund exceeds payment amount',
      });
    }

    const { rows } = await this.pool.query(
      `INSERT INTO subscription_refunds (id, payment_id, invoice_id, tenant_id, amount_minor, reason, status, initiated_by_platform_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, 'succeeded', $7)
       RETURNING *`,
      [uuidv7(), pay.id, params.invoiceId, pay.tenant_id, params.amountMinor, params.reason, params.actorId],
    );

    const fullRefund = params.amountMinor === Number(pay.amount_minor);
    await this.pool.query('UPDATE subscription_payments SET status = $1 WHERE id = $2', [
      fullRefund ? 'refunded' : 'partially_refunded',
      pay.id,
    ]);
    if (fullRefund) {
      await this.pool.query("UPDATE invoices SET status = 'refunded' WHERE id = $1", [
        params.invoiceId,
      ]);
    }

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: pay.tenant_id,
      action: 'billing.invoice_refunded',
      targetType: 'invoice',
      targetId: params.invoiceId,
      afterState: { amount_minor: params.amountMinor, reason: params.reason },
      ip: params.ip,
    });

    return rows[0]!;
  }

  async listCoupons() {
    const { rows } = await this.pool.query('SELECT * FROM coupons ORDER BY created_at DESC');
    return { items: rows };
  }

  async createCoupon(params: {
    actorId: string;
    ip?: string | null;
    body: {
      code: string;
      discount_type: 'percent' | 'fixed_minor';
      discount_value: number;
      max_redemptions?: number | null;
      expires_at?: string | null;
    };
  }) {
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO coupons (id, code, discount_type, discount_value, max_redemptions, expires_at)
         VALUES ($1, upper($2), $3, $4, $5, $6)
         RETURNING *`,
        [
          uuidv7(),
          params.body.code.trim(),
          params.body.discount_type,
          params.body.discount_value,
          params.body.max_redemptions ?? null,
          params.body.expires_at ?? null,
        ],
      );
      await this.audit.record({
        actorType: 'platform_user',
        actorId: params.actorId,
        action: 'coupon.created',
        targetType: 'coupon',
        targetId: (rows[0] as { id: string }).id,
        afterState: params.body,
        ip: params.ip,
      });
      return rows[0]!;
    } catch (err: unknown) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException({ code: 'coupon_exists', message: 'Coupon already exists' });
      }
      throw err;
    }
  }

  async listWebhooks() {
    const { rows } = await this.pool.query(
      `SELECT id, provider, external_event_id, event_type, status, attempts, last_error, processed_at, created_at
         FROM webhook_events
        ORDER BY created_at DESC
        LIMIT 50`,
    );
    return { items: rows };
  }

  async replayWebhook(webhookId: string, actorId: string, ip?: string | null) {
    await this.pool.query("UPDATE webhook_events SET status = 'pending' WHERE id = $1", [webhookId]);
    await this.webhooks.processEvent(webhookId);
    await this.audit.record({
      actorType: 'platform_user',
      actorId,
      action: 'billing.webhook_replayed',
      targetType: 'webhook_event',
      targetId: webhookId,
      ip,
    });
    const { rows } = await this.pool.query('SELECT * FROM webhook_events WHERE id = $1', [webhookId]);
    return rows[0]!;
  }

  // Presets, Feature Flags, Announcements
  async listBusinessTypes() {
    const { rows } = await this.pool.query(
      'SELECT * FROM business_types WHERE deleted_at IS NULL ORDER BY sort_order ASC',
    );
    return { items: rows };
  }

  async updateBusinessType(params: {
    id: string;
    actorId: string;
    ip?: string | null;
    body: {
      label?: string;
      practitioner_label?: string;
      card_label?: string;
      item_label?: string;
      issue_label?: string;
      search_hint?: string;
      card_prefix?: string;
      card_statuses?: Array<{ key: string; label: string }>;
      services?: string[];
    };
  }) {
    const before = await this.pool.query('SELECT * FROM business_types WHERE id = $1', [params.id]);
    if (!before.rows[0]) {
      throw new NotFoundException({ code: 'not_found', message: 'Business type not found' });
    }

    const updated = await this.pool.query(
      `UPDATE business_types
          SET label = COALESCE($1, label),
              practitioner_label = COALESCE($2, practitioner_label),
              card_label = COALESCE($3, card_label),
              item_label = COALESCE($4, item_label),
              issue_label = COALESCE($5, issue_label),
              search_hint = COALESCE($6, search_hint),
              card_prefix = COALESCE($7, card_prefix),
              card_statuses = COALESCE($8::jsonb, card_statuses),
              services = COALESCE($9::jsonb, services),
              version = version + 1
        WHERE id = $10
        RETURNING *`,
      [
        params.body.label ?? null,
        params.body.practitioner_label ?? null,
        params.body.card_label ?? null,
        params.body.item_label ?? null,
        params.body.issue_label ?? null,
        params.body.search_hint ?? null,
        params.body.card_prefix ?? null,
        params.body.card_statuses ? JSON.stringify(params.body.card_statuses) : null,
        params.body.services ? JSON.stringify(params.body.services) : null,
        params.id,
      ],
    );

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      action: 'business_type.updated',
      targetType: 'business_type',
      targetId: params.id,
      beforeState: { label: (before.rows[0] as { label: string }).label },
      afterState: params.body,
      ip: params.ip,
    });

    return updated.rows[0]!;
  }

  async listFeatureFlags() {
    const { rows } = await this.pool.query('SELECT * FROM feature_flags ORDER BY key ASC');
    return { items: rows };
  }

  async upsertFeatureFlag(params: {
    actorId: string;
    ip?: string | null;
    body: { key: string; scope: 'global' | 'plan' | 'tenant'; scope_id?: string | null; enabled: boolean };
  }) {
    const scopeId = params.body.scope === 'global' ? null : (params.body.scope_id ?? null);
    const { rows } = await this.pool.query(
      `INSERT INTO feature_flags (id, key, scope, scope_id, enabled)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (key, scope, COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET enabled = EXCLUDED.enabled
       RETURNING *`,
      [uuidv7(), params.body.key.trim(), params.body.scope, scopeId, params.body.enabled],
    );
    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: params.body.scope === 'tenant' ? scopeId : null,
      action: 'feature_flag.updated',
      targetType: 'feature_flag',
      targetId: params.body.key,
      afterState: params.body,
      ip: params.ip,
    });
    return rows[0]!;
  }

  async listAnnouncements() {
    const { rows } = await this.pool.query(
      'SELECT * FROM announcements WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 50',
    );
    return { items: rows };
  }

  async createAnnouncement(params: {
    actorId: string;
    ip?: string | null;
    body: {
      title: string;
      body: string;
      audience: 'all' | 'plan' | 'tenant';
      audience_target_id?: string | null;
      starts_at: string;
      ends_at: string;
    };
  }) {
    const { rows } = await this.pool.query(
      `INSERT INTO announcements (id, title, body, audience, audience_target_id, starts_at, ends_at, created_by_platform_user_id)
       VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, $8)
       RETURNING *`,
      [
        uuidv7(),
        params.body.title.trim(),
        params.body.body.trim(),
        params.body.audience,
        params.body.audience_target_id ?? null,
        params.body.starts_at,
        params.body.ends_at,
        params.actorId,
      ],
    );
    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      action: 'announcement.created',
      targetType: 'announcement',
      targetId: (rows[0] as { id: string }).id,
      ip: params.ip,
    });
    return rows[0]!;
  }

  // Platform Staff & Audit Log
  async listPlatformUsers() {
    const { rows } = await this.pool.query(
      `SELECT id, email, name, role, mfa_enabled, status, last_login_at, created_at
         FROM platform_users
        WHERE deleted_at IS NULL
        ORDER BY created_at ASC`,
    );
    return { items: rows };
  }

  async createPlatformUser(params: {
    actorId: string;
    ip?: string | null;
    body: { email: string; name: string; role: PlatformRole; password: string };
  }) {
    const hash = await argon2.hash(params.body.password, { type: argon2.argon2id });
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO platform_users (id, email, name, password_hash, role, mfa_enabled, status)
         VALUES ($1, $2, $3, $4, $5, false, 'active')
         RETURNING id, email, name, role, mfa_enabled, status, created_at`,
        [uuidv7(), params.body.email.trim().toLowerCase(), params.body.name.trim(), hash, params.body.role],
      );
      await this.audit.record({
        actorType: 'platform_user',
        actorId: params.actorId,
        action: 'platform_user.created',
        targetType: 'platform_user',
        targetId: (rows[0] as { id: string }).id,
        afterState: { email: params.body.email, role: params.body.role },
        ip: params.ip,
      });
      return rows[0]!;
    } catch (err: unknown) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException({
          code: 'platform_user_exists',
          message: 'A platform user with this email already exists',
        });
      }
      throw err;
    }
  }

  async updatePlatformUser(params: {
    id: string;
    actorId: string;
    ip?: string | null;
    body: { role?: PlatformRole; status?: 'active' | 'disabled' };
  }) {
    const updated = await this.pool.query(
      `UPDATE platform_users
          SET role = COALESCE($1, role),
              status = COALESCE($2, status),
              version = version + 1
        WHERE id = $3 AND deleted_at IS NULL
        RETURNING id, email, name, role, mfa_enabled, status`,
      [params.body.role ?? null, params.body.status ?? null, params.id],
    );
    if (!updated.rows[0]) {
      throw new NotFoundException({ code: 'not_found', message: 'Platform user not found' });
    }
    if (params.body.status === 'disabled') {
      await this.pool.query('UPDATE platform_sessions SET revoked_at = now() WHERE platform_user_id = $1', [
        params.id,
      ]);
    }
    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      action: 'platform_user.updated',
      targetType: 'platform_user',
      targetId: params.id,
      afterState: params.body,
      ip: params.ip,
    });
    return updated.rows[0]!;
  }

  async listAuditLog(params: {
    actorId?: string;
    tenantId?: string;
    from?: string;
    to?: string;
    limit: number;
  }) {
    const values: unknown[] = [params.limit];
    const conditions: string[] = ['1=1'];
    if (params.actorId) {
      values.push(params.actorId);
      conditions.push(`actor_id = $${values.length}::uuid`);
    }
    if (params.tenantId) {
      values.push(params.tenantId);
      conditions.push(`tenant_id = $${values.length}::uuid`);
    }
    if (params.from) {
      values.push(params.from);
      conditions.push(`created_at >= $${values.length}::timestamptz`);
    }
    if (params.to) {
      values.push(params.to);
      conditions.push(`created_at <= $${values.length}::timestamptz`);
    }

    const { rows } = await this.pool.query(
      `SELECT id, actor_type, actor_id, tenant_id, action, target_type, target_id,
              before_state, after_state, metadata, ip, created_at
         FROM audit_log
        WHERE ${conditions.join(' AND ')}
        ORDER BY created_at DESC
        LIMIT $1`,
      values,
    );
    return { items: rows };
  }
}
