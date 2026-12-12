import { ForbiddenException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

export interface PlanLimits {
  max_users: number | null;
  max_appointments_per_month: number | null;
  max_open_cards: number | null;
}

export interface TenantUsage {
  users: number;
  appointments_this_month: number;
  open_cards: number;
}

@Injectable()
export class PlanLimitService {
  async getLimitsAndUsage(
    client: PoolClient,
    tenantId: string,
  ): Promise<{ limits: PlanLimits; usage: TenantUsage }> {
    const planRes = await client.query<{ limits: Partial<PlanLimits> }>(
      `SELECT p.limits
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
        WHERE s.tenant_id = $1`,
      [tenantId],
    );

    const rawLimits = planRes.rows[0]?.limits ?? {};
    const limits: PlanLimits = {
      max_users: typeof rawLimits.max_users === 'number' ? rawLimits.max_users : null,
      max_appointments_per_month:
        typeof rawLimits.max_appointments_per_month === 'number'
          ? rawLimits.max_appointments_per_month
          : null,
      max_open_cards: typeof rawLimits.max_open_cards === 'number' ? rawLimits.max_open_cards : null,
    };

    const usageRes = await client.query<{
      users: string;
      appts: string;
      open_cards: string;
    }>(
      `SELECT
        (SELECT count(*) FROM memberships WHERE tenant_id = $1 AND status IN ('active', 'invited') AND deleted_at IS NULL)::text AS users,
        (SELECT count(*) FROM appointments WHERE tenant_id = $1 AND deleted_at IS NULL AND starts_at >= date_trunc('month', now()))::text AS appts,
        (SELECT count(*) FROM service_cards WHERE tenant_id = $1 AND deleted_at IS NULL AND status <> 'closed')::text AS open_cards`,
      [tenantId],
    );

    const row = usageRes.rows[0];
    return {
      limits,
      usage: {
        users: Number(row?.users ?? 0),
        appointments_this_month: Number(row?.appts ?? 0),
        open_cards: Number(row?.open_cards ?? 0),
      },
    };
  }

  async assertWithinLimit(
    client: PoolClient,
    tenantId: string,
    kind: 'users' | 'appointments_this_month' | 'open_cards',
  ): Promise<void> {
    const { limits, usage } = await this.getLimitsAndUsage(client, tenantId);
    const limitMap: Record<typeof kind, { max: number | null; current: number }> = {
      users: { max: limits.max_users, current: usage.users },
      appointments_this_month: {
        max: limits.max_appointments_per_month,
        current: usage.appointments_this_month,
      },
      open_cards: { max: limits.max_open_cards, current: usage.open_cards },
    };

    const target = limitMap[kind];
    if (target.max !== null && target.current >= target.max) {
      throw new ForbiddenException({
        code: 'plan_limit_reached',
        message: `Plan limit reached for ${kind} (${target.current}/${target.max}). Upgrade to add more.`,
        fields: {
          limit: kind,
          current: String(target.current),
          max: String(target.max),
        },
      });
    }
  }
}
