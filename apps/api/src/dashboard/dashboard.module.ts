import { Controller, Get, Inject, Injectable, Module, Req, UseGuards } from '@nestjs/common';
import { computeCardBalance, isCardOverdue } from '@counterdesk/contracts/domain';
import type { AccessScope } from '@counterdesk/contracts/permissions';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { TenantDbService } from '../db/tenant-db.service.js';

@Injectable()
export class DashboardService {
  constructor(@Inject(TenantDbService) private readonly db: TenantDbService) {}

  async getToday(tenantId: string, userId: string, scope: AccessScope) {
    return this.db.withTenant(tenantId, async (client) => {
      const tzRes = await client.query<{ timezone: string }>(
        'SELECT timezone FROM tenants WHERE id = $1',
        [tenantId],
      );
      const tz = tzRes.rows[0]?.timezone ?? 'Asia/Kolkata';

      const scopeFilter = scope === 'own' ? 'AND a.practitioner_user_id = $2' : '';
      const scopeParams = scope === 'own' ? [tz, userId] : [tz];

      const todayAppts = await client.query(
        `SELECT a.id, a.customer_id, c.name AS customer_name, c.phone_e164 AS customer_phone_e164,
                a.service, a.starts_at, a.practitioner_user_id, u.name AS practitioner_name,
                a.status, a.price_minor::bigint, a.reminder_opened_at
           FROM appointments a
           JOIN customers c ON c.id = a.customer_id
           LEFT JOIN users u ON u.id = a.practitioner_user_id
          WHERE a.deleted_at IS NULL
            AND (a.starts_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date
            ${scopeFilter}
          ORDER BY a.starts_at ASC`,
        scopeParams,
      );

      const tomorrowReminders = await client.query(
        `SELECT a.id, a.customer_id, c.name AS customer_name, c.phone_e164 AS customer_phone_e164,
                a.service, a.starts_at, a.practitioner_user_id, u.name AS practitioner_name,
                a.status, a.reminder_opened_at
           FROM appointments a
           JOIN customers c ON c.id = a.customer_id
           LEFT JOIN users u ON u.id = a.practitioner_user_id
          WHERE a.deleted_at IS NULL
            AND a.status IN ('booked', 'confirmed')
            AND (a.starts_at AT TIME ZONE $1)::date = ((now() AT TIME ZONE $1)::date + 1)
            ${scopeFilter}
          ORDER BY a.starts_at ASC`,
        scopeParams,
      );

      const cardScopeFilter = scope === 'own' ? 'AND sc.practitioner_user_id = $1' : '';
      const cardScopeParams = scope === 'own' ? [userId] : [];
      const openCardsRes = await client.query<{
        id: string;
        number: string;
        customer_id: string;
        customer_name: string;
        customer_phone_e164: string;
        item: string;
        status: string;
        amount_minor: string;
        advance_minor: string;
        due_on: Date | null;
        notify_opened_at: Date | null;
      }>(
        `SELECT sc.id, sc.number, sc.customer_id, c.name AS customer_name, c.phone_e164 AS customer_phone_e164,
                sc.item, sc.status, sc.amount_minor::bigint, sc.advance_minor::bigint,
                sc.due_on, sc.notify_opened_at
           FROM service_cards sc
           JOIN customers c ON c.id = sc.customer_id
          WHERE sc.deleted_at IS NULL
            AND sc.status <> 'closed'
            ${cardScopeFilter}
          ORDER BY sc.created_at DESC`,
        cardScopeParams,
      );

      const openCards = openCardsRes.rows.map((r) => {
        const amountMinor = Number(r.amount_minor);
        const advanceMinor = Number(r.advance_minor);
        return {
          ...r,
          amount_minor: amountMinor,
          advance_minor: advanceMinor,
          balance_minor: computeCardBalance(amountMinor, advanceMinor),
          overdue: isCardOverdue(r.due_on, r.status),
        };
      });

      const readyCards = openCards.filter((c) => c.status === 'ready');
      const balanceDueMinor = openCards.reduce((sum, c) => sum + c.balance_minor, 0);
      const doneToday = todayAppts.rows.filter(
        (r) => (r as { status: string }).status === 'done',
      ).length;

      return {
        counters: {
          appointments_today: todayAppts.rows.length,
          appointments_done: doneToday,
          reminders_tomorrow: tomorrowReminders.rows.filter(
            (r) => !(r as { reminder_opened_at: Date | null }).reminder_opened_at,
          ).length,
          open_cards: openCards.length,
          ready_cards: readyCards.length,
          balance_due_minor: balanceDueMinor,
        },
        today_schedule: todayAppts.rows.map((r) => ({
          ...r,
          price_minor: Number((r as { price_minor: string }).price_minor),
        })),
        tomorrow_reminders: tomorrowReminders.rows,
        ready_for_pickup: readyCards,
      };
    });
  }
}

@Controller('api/v1/dashboard')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class DashboardController {
  constructor(@Inject(DashboardService) private readonly dashboard: DashboardService) {}

  @Get('today')
  @RequireTenantPermission('today.view')
  getToday(@Req() req: TenantRequest) {
    return this.dashboard.getToday(
      req.tenantAuth!.tenantId,
      req.tenantAuth!.userId,
      req.tenantAccessScope ?? 'all',
    );
  }
}

@Module({
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
