import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Pool } from 'pg';
import { SessionCacheService } from '../auth/session-cache.service.js';
import { TokenService } from '../auth/token.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { generateOpaqueToken, sha256Hex } from '../common/crypto/crypto.utils.js';
import { decodeCursor, encodeCursor } from '../common/http/concurrency.utils.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { PG_POOL } from '../infra/infra.tokens.js';

@Injectable()
export class AdminTenantsService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(SessionCacheService) private readonly sessionCache: SessionCacheService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async getOverview(from?: string, to?: string) {
    const fromIso = from ?? new Date(Date.now() - 30 * 86400 * 1000).toISOString();
    const toIso = to ?? new Date().toISOString();

    const summary = await this.pool.query<{
      active_tenants: string;
      trial_tenants: string;
      past_due_tenants: string;
      suspended_tenants: string;
      trials_ending_soon: string;
      new_this_week: string;
    }>(
      `SELECT
        count(*) FILTER (WHERE status = 'active')::text AS active_tenants,
        count(*) FILTER (WHERE status = 'trial')::text AS trial_tenants,
        count(*) FILTER (WHERE status = 'past_due')::text AS past_due_tenants,
        count(*) FILTER (WHERE status = 'suspended')::text AS suspended_tenants,
        count(*) FILTER (WHERE status = 'trial' AND trial_ends_at <= now() + interval '3 days')::text AS trials_ending_soon,
        count(*) FILTER (WHERE created_at >= now() - interval '7 days')::text AS new_this_week
       FROM tenants
      WHERE deleted_at IS NULL`,
    );

    const mrrRes = await this.pool.query<{ mrr_minor: string }>(
      `SELECT COALESCE(sum(
         CASE WHEN s.billing_period = 'year' THEN round(p.price_yearly_minor / 12.0)
              ELSE p.price_monthly_minor END
       ), 0)::bigint::text AS mrr_minor
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
         JOIN tenants t ON t.id = s.tenant_id
        WHERE t.deleted_at IS NULL AND s.status IN ('active', 'past_due')`,
    );

    const planMix = await this.pool.query<{ code: string; name: string; count: string }>(
      `SELECT p.code, p.name, count(s.id)::text AS count
         FROM plans p
         LEFT JOIN subscriptions s ON s.plan_id = p.id
         LEFT JOIN tenants t ON t.id = s.tenant_id AND t.deleted_at IS NULL
        WHERE p.deleted_at IS NULL
        GROUP BY p.id, p.code, p.name
        ORDER BY p.price_monthly_minor ASC`,
    );

    const failedRes = await this.pool.query<{ failed_payments: string }>(
      `SELECT count(*)::text AS failed_payments
         FROM subscription_payments
        WHERE status = 'failed' AND created_at BETWEEN $1::timestamptz AND $2::timestamptz`,
      [fromIso, toIso],
    );

    const attentionRes = await this.pool.query(
      `SELECT t.id, t.name, t.status, p.name AS plan_name, t.trial_ends_at
         FROM tenants t
         LEFT JOIN subscriptions s ON s.tenant_id = t.id
         LEFT JOIN plans p ON p.id = s.plan_id
        WHERE t.deleted_at IS NULL
          AND (
            t.status IN ('past_due', 'suspended')
            OR (t.status = 'trial' AND t.trial_ends_at <= now() + interval '3 days')
          )
        ORDER BY t.updated_at DESC
        LIMIT 15`,
    );

    const sRow = summary.rows[0];
    return {
      metrics: {
        active_tenants: Number(sRow?.active_tenants ?? 0),
        trial_tenants: Number(sRow?.trial_tenants ?? 0),
        past_due_tenants: Number(sRow?.past_due_tenants ?? 0),
        suspended_tenants: Number(sRow?.suspended_tenants ?? 0),
        trials_ending_soon: Number(sRow?.trials_ending_soon ?? 0),
        new_this_week: Number(sRow?.new_this_week ?? 0),
        mrr_minor: Number(mrrRes.rows[0]?.mrr_minor ?? 0),
        failed_payments: Number(failedRes.rows[0]?.failed_payments ?? 0),
      },
      plan_mix: planMix.rows.map((r) => ({ code: r.code, name: r.name, count: Number(r.count) })),
      needs_attention: attentionRes.rows,
    };
  }

  async listTenants(params: {
    q?: string;
    status?: string;
    plan?: string;
    type?: string;
    limit: number;
    cursor?: string;
  }) {
    const decoded = decodeCursor(params.cursor);
    const values: unknown[] = [params.limit + 1];
    const conditions: string[] = ['t.deleted_at IS NULL'];

    if (params.q?.trim()) {
      values.push(`%${params.q.trim()}%`);
      const p = values.length;
      conditions.push(
        `(t.name ILIKE $${p} OR u.email ILIKE $${p} OR u.phone_e164 ILIKE $${p} OR t.id::text ILIKE $${p})`,
      );
    }
    if (params.status && params.status !== 'all') {
      values.push(params.status);
      conditions.push(`t.status = $${values.length}`);
    }
    if (params.plan && params.plan !== 'all') {
      values.push(params.plan);
      conditions.push(`p.code = $${values.length}`);
    }
    if (params.type && params.type !== 'all') {
      values.push(params.type);
      conditions.push(`bt.key = $${values.length}`);
    }
    if (decoded) {
      values.push(decoded.ts, decoded.id);
      conditions.push(
        `(t.created_at, t.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
      );
    }

    const sql = `
      SELECT t.id, t.name, t.status, t.country_code, t.currency, t.trial_ends_at, t.created_at,
             bt.key AS business_type_key, bt.label AS business_type_label,
             p.code AS plan_code, p.name AS plan_name,
             u.name AS owner_name, u.email AS owner_email, u.phone_e164 AS owner_phone,
             (SELECT count(*)::int FROM memberships m WHERE m.tenant_id = t.id AND m.status = 'active' AND m.deleted_at IS NULL) AS user_count,
             (SELECT count(*)::int FROM appointments a WHERE a.tenant_id = t.id AND a.deleted_at IS NULL AND a.starts_at >= date_trunc('month', now())) AS monthly_appointments
        FROM tenants t
        JOIN business_types bt ON bt.id = t.business_type_id
        JOIN users u ON u.id = t.owner_user_id
        LEFT JOIN subscriptions s ON s.tenant_id = t.id
        LEFT JOIN plans p ON p.id = s.plan_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT $1
    `;

    const { rows } = await this.pool.query<{ created_at: Date; id: string }>(sql, values);
    const hasMore = rows.length > params.limit;
    const items = hasMore ? rows.slice(0, params.limit) : rows;
    const last = items[items.length - 1];
    const next_cursor = hasMore && last ? encodeCursor(last.created_at, last.id) : null;

    return { items, next_cursor };
  }

  async getTenantDetail(tenantId: string) {
    const tenantRes = await this.pool.query(
      `SELECT t.*, bt.key AS business_type_key, bt.label AS business_type_label,
              u.name AS owner_name, u.email AS owner_email, u.phone_e164 AS owner_phone,
              s.id AS subscription_id, s.billing_period, s.status AS subscription_status,
              s.current_period_end, s.retry_count,
              p.id AS plan_id, p.code AS plan_code, p.name AS plan_name, p.limits AS plan_limits
         FROM tenants t
         JOIN business_types bt ON bt.id = t.business_type_id
         JOIN users u ON u.id = t.owner_user_id
         LEFT JOIN subscriptions s ON s.tenant_id = t.id
         LEFT JOIN plans p ON p.id = s.plan_id
        WHERE t.id = $1`,
      [tenantId],
    );
    const tenant = tenantRes.rows[0];
    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }

    const usageRes = await this.pool.query<{
      users: string;
      appts_month: string;
      open_cards: string;
    }>(
      `SELECT
        (SELECT count(*) FROM memberships WHERE tenant_id = $1 AND status IN ('active','invited') AND deleted_at IS NULL)::text AS users,
        (SELECT count(*) FROM appointments WHERE tenant_id = $1 AND deleted_at IS NULL AND starts_at >= date_trunc('month', now()))::text AS appts_month,
        (SELECT count(*) FROM service_cards WHERE tenant_id = $1 AND deleted_at IS NULL AND status <> 'closed')::text AS open_cards`,
      [tenantId],
    );

    const users = await this.pool.query(
      `SELECT m.id AS membership_id, u.id AS user_id, u.name, u.email, u.phone_e164,
              m.role, m.status, u.locked_until
         FROM memberships m
         JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = $1 AND m.deleted_at IS NULL
        ORDER BY m.created_at ASC`,
      [tenantId],
    );

    const invoices = await this.pool.query(
      `SELECT id, number, total_minor::bigint, tax_minor::bigint, currency, status, issued_at
         FROM invoices WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [tenantId],
    );

    const notes = await this.pool.query(
      `SELECT tn.id, tn.body, tn.created_at, pu.name AS author_name
         FROM tenant_notes tn
         JOIN platform_users pu ON pu.id = tn.author_platform_user_id
        WHERE tn.tenant_id = $1
        ORDER BY tn.created_at DESC`,
      [tenantId],
    );

    const audit = await this.pool.query(
      `SELECT id, actor_type, actor_id, action, target_type, target_id, before_state, after_state, metadata, ip, created_at
         FROM audit_log
        WHERE tenant_id = $1
        ORDER BY created_at DESC
        LIMIT 30`,
      [tenantId],
    );

    return {
      tenant,
      usage: {
        users: Number(usageRes.rows[0]?.users ?? 0),
        appointments_this_month: Number(usageRes.rows[0]?.appts_month ?? 0),
        open_cards: Number(usageRes.rows[0]?.open_cards ?? 0),
      },
      users: users.rows,
      invoices: invoices.rows.map((i) => ({
        ...i,
        total_minor: Number((i as { total_minor: string }).total_minor),
        tax_minor: Number((i as { tax_minor: string }).tax_minor),
      })),
      notes: notes.rows,
      audit_trail: audit.rows,
    };
  }

  async suspendTenant(params: {
    tenantId: string;
    actorId: string;
    reason?: string;
    ip?: string | null;
  }) {
    const before = await this.pool.query<{ status: string }>(
      'SELECT status FROM tenants WHERE id = $1 AND deleted_at IS NULL',
      [params.tenantId],
    );
    if (!before.rows[0]) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }

    await this.pool.query("UPDATE tenants SET status = 'suspended' WHERE id = $1", [params.tenantId]);
    await this.pool.query("UPDATE subscriptions SET status = 'suspended' WHERE tenant_id = $1", [
      params.tenantId,
    ]);
    await this.invalidateTenantCaches(params.tenantId);

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: params.tenantId,
      action: 'tenant.suspended',
      targetType: 'tenant',
      targetId: params.tenantId,
      beforeState: { status: before.rows[0].status },
      afterState: { status: 'suspended' },
      metadata: { reason: params.reason ?? '' },
      ip: params.ip,
    });

    return { id: params.tenantId, status: 'suspended' };
  }

  async reactivateTenant(params: { tenantId: string; actorId: string; ip?: string | null }) {
    const before = await this.pool.query<{ status: string; trial_ends_at: Date | null }>(
      'SELECT status, trial_ends_at FROM tenants WHERE id = $1 AND deleted_at IS NULL',
      [params.tenantId],
    );
    const cur = before.rows[0];
    if (!cur) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }

    const nextStatus =
      cur.trial_ends_at && cur.trial_ends_at.getTime() > Date.now() ? 'trial' : 'active';

    await this.pool.query('UPDATE tenants SET status = $1, deleted_at = NULL, purge_after = NULL WHERE id = $2', [
      nextStatus,
      params.tenantId,
    ]);
    await this.pool.query('UPDATE subscriptions SET status = $1 WHERE tenant_id = $2', [
      nextStatus,
      params.tenantId,
    ]);
    await this.invalidateTenantCaches(params.tenantId);

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: params.tenantId,
      action: 'tenant.reactivated',
      targetType: 'tenant',
      targetId: params.tenantId,
      beforeState: { status: cur.status },
      afterState: { status: nextStatus },
      ip: params.ip,
    });

    return { id: params.tenantId, status: nextStatus };
  }

  async extendTrial(params: {
    tenantId: string;
    days: number;
    actorId: string;
    ip?: string | null;
  }) {
    const res = await this.pool.query<{ trial_ends_at: Date | null }>(
      'SELECT trial_ends_at FROM tenants WHERE id = $1 AND deleted_at IS NULL',
      [params.tenantId],
    );
    const cur = res.rows[0];
    if (!cur) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }

    const base =
      cur.trial_ends_at && cur.trial_ends_at.getTime() > Date.now()
        ? cur.trial_ends_at
        : new Date();
    const nextEnd = new Date(base.getTime() + params.days * 86400 * 1000);

    await this.pool.query(
      "UPDATE tenants SET trial_ends_at = $1, status = 'trial' WHERE id = $2",
      [nextEnd.toISOString(), params.tenantId],
    );
    await this.pool.query(
      "UPDATE subscriptions SET current_period_end = $1, status = 'trial' WHERE tenant_id = $2",
      [nextEnd.toISOString(), params.tenantId],
    );
    await this.invalidateTenantCaches(params.tenantId);

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: params.tenantId,
      action: 'tenant.trial_extended',
      targetType: 'tenant',
      targetId: params.tenantId,
      beforeState: { trial_ends_at: cur.trial_ends_at },
      afterState: { trial_ends_at: nextEnd.toISOString(), added_days: params.days },
      ip: params.ip,
    });

    return { id: params.tenantId, trial_ends_at: nextEnd.toISOString() };
  }

  async softDeleteTenant(params: { tenantId: string; actorId: string; ip?: string | null }) {
    const res = await this.pool.query(
      `UPDATE tenants
          SET deleted_at = now(),
              purge_after = now() + interval '30 days'
        WHERE id = $1 AND deleted_at IS NULL
        RETURNING id`,
      [params.tenantId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }
    await this.pool.query('UPDATE tenant_sessions SET revoked_at = now() WHERE tenant_id = $1', [
      params.tenantId,
    ]);
    await this.invalidateTenantCaches(params.tenantId);

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: params.tenantId,
      action: 'tenant.soft_deleted',
      targetType: 'tenant',
      targetId: params.tenantId,
      ip: params.ip,
    });

    return { deleted: true };
  }

  async impersonateReadOnly(params: {
    tenantId: string;
    actorId: string;
    reason: string;
    ip?: string | null;
    userAgent?: string | null;
  }) {
    if (!params.reason.trim()) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Impersonation reason is required',
        fields: { reason: 'required' },
      });
    }

    const memRes = await this.pool.query<{
      membership_id: string;
      user_id: string;
      role: 'owner';
      permission_version: number;
    }>(
      `SELECT m.id AS membership_id, m.user_id, m.role, m.permission_version
         FROM memberships m
         JOIN tenants t ON t.id = m.tenant_id
        WHERE m.tenant_id = $1 AND m.role = 'owner' AND m.status = 'active' AND m.deleted_at IS NULL AND t.deleted_at IS NULL
        LIMIT 1`,
      [params.tenantId],
    );
    const ownerMem = memRes.rows[0];
    if (!ownerMem) {
      throw new NotFoundException({
        code: 'not_found',
        message: 'Active owner membership not found for tenant',
      });
    }

    const sessionId = uuidv7();
    const refreshToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await this.pool.query(
      `INSERT INTO tenant_sessions (
        id, tenant_id, user_id, membership_id, refresh_token_hash,
        impersonated_by_platform_user_id, impersonation_reason, is_read_only, expires_at, ip, user_agent
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $9, $10)`,
      [
        sessionId,
        params.tenantId,
        ownerMem.user_id,
        ownerMem.membership_id,
        sha256Hex(refreshToken),
        params.actorId,
        params.reason.trim(),
        expiresAt.toISOString(),
        params.ip ?? null,
        params.userAgent ?? null,
      ],
    );

    const accessToken = await this.tokens.signTenantAccessToken({
      sub: ownerMem.user_id,
      tid: params.tenantId,
      mid: ownerMem.membership_id,
      sid: sessionId,
      role: 'owner',
      pv: ownerMem.permission_version,
      ro: true,
      impBy: params.actorId,
    });

    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: params.tenantId,
      action: 'support.impersonation_started',
      targetType: 'tenant_session',
      targetId: sessionId,
      metadata: { reason: params.reason.trim(), expires_at: expiresAt.toISOString() },
      ip: params.ip,
    });

    return {
      access_token: accessToken,
      tenant_id: params.tenantId,
      expires_at: expiresAt.toISOString(),
      read_only: true,
      reason: params.reason.trim(),
    };
  }

  async addNote(params: {
    tenantId: string;
    actorId: string;
    body: string;
    ip?: string | null;
  }) {
    const { rows } = await this.pool.query(
      `INSERT INTO tenant_notes (id, tenant_id, author_platform_user_id, body)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [uuidv7(), params.tenantId, params.actorId, params.body.trim()],
    );
    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: params.tenantId,
      action: 'support.note_added',
      targetType: 'tenant_note',
      targetId: (rows[0] as { id: string }).id,
      ip: params.ip,
    });
    return rows[0]!;
  }

  async resetUserAccess(params: {
    tenantId: string;
    userId: string;
    actorId: string;
    ip?: string | null;
  }) {
    await this.pool.query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
      [params.userId],
    );
    const memRes = await this.pool.query<{ id: string }>(
      'SELECT id FROM memberships WHERE tenant_id = $1 AND user_id = $2',
      [params.tenantId, params.userId],
    );
    const mem = memRes.rows[0];
    if (!mem) {
      throw new NotFoundException({ code: 'not_found', message: 'Membership not found' });
    }
    await this.sessionCache.revokeMembershipSessions(mem.id);
    await this.audit.record({
      actorType: 'platform_user',
      actorId: params.actorId,
      tenantId: params.tenantId,
      action: 'support.user_access_reset',
      targetType: 'user',
      targetId: params.userId,
      ip: params.ip,
    });
    return { reset: true };
  }

  private async invalidateTenantCaches(tenantId: string) {
    const { rows } = await this.pool.query<{ id: string }>(
      'SELECT id FROM memberships WHERE tenant_id = $1 AND deleted_at IS NULL',
      [tenantId],
    );
    for (const row of rows) {
      await this.sessionCache.invalidateMembership(row.id);
    }
  }
}
