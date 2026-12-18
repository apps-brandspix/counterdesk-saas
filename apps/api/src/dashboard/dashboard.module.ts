import { Controller, Get, Inject, Injectable, Module, Req, UseGuards } from '@nestjs/common';
import type { Db } from 'mongodb';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { TenantAuthGuard, type TenantAuthContext, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type CustomerDoc,
  type ServiceCardDoc,
  type TenantDoc,
} from '../db/collections.js';
import { TenantRepositoryFactory } from '../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../infra/infra.tokens.js';

function dayKeyInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

@Injectable()
export class DashboardService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
  ) {}

  async getToday(auth: TenantAuthContext) {
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: auth.tenantId, deleted_at: null });
    const tz = tenant?.timezone ?? 'Asia/Kolkata';
    const now = new Date();
    const todayKey = dayKeyInZone(now, tz);
    const tomorrowKey = dayKeyInZone(new Date(now.getTime() + 24 * 60 * 60 * 1000), tz);

    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);
    const customersRepo = this.repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);

    const apptFilter: Record<string, unknown> = {
      scheduled_at: {
        $gte: new Date(now.getTime() - 48 * 60 * 60 * 1000),
        $lte: new Date(now.getTime() + 72 * 60 * 60 * 1000),
      },
    };
    if (TENANT_PERMISSIONS[auth.role]['appointments.view'] === 'own') {
      apptFilter['practitioner_id'] = auth.userId;
    }

    const cardFilter: Record<string, unknown> = { status: { $ne: 'closed' } };
    if (TENANT_PERMISSIONS[auth.role]['cards.view'] === 'own') {
      cardFilter['practitioner_id'] = auth.userId;
    }

    const [appts, openCards, customers] = await Promise.all([
      apptsRepo.findMany(auth.tenantId, apptFilter, { sort: { scheduled_at: 1 } }),
      cardsRepo.findMany(auth.tenantId, cardFilter, { sort: { created_at: -1 } }),
      customersRepo.findMany(auth.tenantId, {}),
    ]);

    const customerMap = new Map(customers.map((c) => [c._id, c]));

    const todayAppts = appts.filter((a) => dayKeyInZone(a.scheduled_at, tz) === todayKey);
    const tomorrowReminders = appts.filter(
      (a) =>
        dayKeyInZone(a.scheduled_at, tz) === tomorrowKey &&
        (a.status === 'booked' || a.status === 'confirmed'),
    );
    const readyCards = openCards.filter((c) => c.status === 'ready');
    const canSeeMoneyTotals = TENANT_PERMISSIONS[auth.role]['reports.money_totals'] !== 'none';
    const balanceDueMinor = canSeeMoneyTotals
      ? openCards.reduce((sum, c) => sum + c.balance_minor, 0)
      : null;

    return {
      date: todayKey,
      timezone: tz,
      counters: {
        today_total: todayAppts.length,
        today_done: todayAppts.filter((a) => a.status === 'done').length,
        tomorrow_reminders: tomorrowReminders.length,
        open_cards: openCards.length,
        ready_cards: readyCards.length,
        balance_due_minor: balanceDueMinor,
      },
      today_appointments: todayAppts.map((a) => ({
        id: a._id,
        customer_id: a.customer_id,
        customer_name: customerMap.get(a.customer_id)?.name ?? 'Customer',
        customer_phone: customerMap.get(a.customer_id)?.phone ?? '',
        service: a.service,
        starts_at: a.scheduled_at.toISOString(),
        status: a.status,
        reminder_opened_at: a.reminder_opened_at?.toISOString() ?? null,
      })),
      tomorrow_reminders: tomorrowReminders.map((a) => ({
        id: a._id,
        customer_id: a.customer_id,
        customer_name: customerMap.get(a.customer_id)?.name ?? 'Customer',
        customer_phone: customerMap.get(a.customer_id)?.phone ?? '',
        service: a.service,
        starts_at: a.scheduled_at.toISOString(),
        status: a.status,
        reminder_opened_at: a.reminder_opened_at?.toISOString() ?? null,
      })),
      ready_cards: readyCards.map((c) => ({
        id: c._id,
        number: c.card_number,
        customer_id: c.customer_id,
        customer_name: customerMap.get(c.customer_id)?.name ?? 'Customer',
        customer_phone: customerMap.get(c.customer_id)?.phone ?? '',
        item: c.item,
        balance_minor: c.balance_minor,
        status: c.status,
        message_opened_at: c.message_opened_at?.toISOString() ?? null,
      })),
    };
  }
}

@Controller('api/v1/dashboard')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class DashboardController {
  constructor(@Inject(DashboardService) private readonly dashboard: DashboardService) {}

  @Get('today')
  @RequireTenantPermission('today.view')
  getToday(@Req() req: TenantRequest) {
    return this.dashboard.getToday(req.tenantAuth!);
  }
}

@Module({
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
