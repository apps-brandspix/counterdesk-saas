import { Controller, Get, Header, Inject, Injectable, Module, Query, Req, UseGuards } from '@nestjs/common';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type ServiceCardDoc,
} from '../db/collections.js';
import { TenantRepositoryFactory } from '../db/tenant-scoped.repository.js';

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class ReportsService {
  constructor(
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
  ) {}

  async getSummary(tenantId: string, query: { from?: string; to?: string }) {
    const now = new Date();
    const fromDate = query.from ? new Date(query.from) : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const toDate = query.to ? new Date(query.to) : now;

    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);

    const [appts, cards] = await Promise.all([
      apptsRepo.findMany(tenantId, { scheduled_at: { $gte: fromDate, $lte: toDate } }),
      cardsRepo.findMany(tenantId, { created_at: { $gte: fromDate, $lte: toDate } }),
    ]);

    const totalAppts = appts.length;
    const doneAppts = appts.filter((a) => a.status === 'done').length;
    const noShowAppts = appts.filter((a) => a.status === 'no_show').length;
    const noShowRateBps = totalAppts > 0 ? Math.round((noShowAppts * 10000) / totalAppts) : 0;

    const closedCards = cards.filter((c) => c.status === 'closed');
    const closedRevenueMinor = closedCards.reduce((sum, c) => sum + c.total_minor, 0);
    const outstandingBalanceMinor = cards
      .filter((c) => c.status !== 'closed')
      .reduce((sum, c) => sum + c.balance_minor, 0);

    const byDayMap = new Map<string, number>();
    const byPractitionerMap = new Map<string, number>();
    for (const a of appts) {
      const day = a.scheduled_at.toISOString().slice(0, 10);
      byDayMap.set(day, (byDayMap.get(day) ?? 0) + 1);
      const prac = a.practitioner_id ?? 'unassigned';
      byPractitionerMap.set(prac, (byPractitionerMap.get(prac) ?? 0) + 1);
    }

    return {
      range: { from: fromDate.toISOString(), to: toDate.toISOString() },
      summary: {
        appointments_total: totalAppts,
        appointments_done: doneAppts,
        appointments_no_show: noShowAppts,
        no_show_rate_bps: noShowRateBps,
        cards_opened: cards.length,
        cards_closed: closedCards.length,
        closed_revenue_minor: closedRevenueMinor,
        outstanding_balance_minor: outstandingBalanceMinor,
      },
      appointments_by_day: Array.from(byDayMap.entries()).map(([date, count]) => ({ date, count })),
      appointments_by_practitioner: Array.from(byPractitionerMap.entries()).map(
        ([practitioner_id, count]) => ({ practitioner_id, count }),
      ),
    };
  }

  async exportCsv(tenantId: string, query: { from?: string; to?: string }): Promise<string> {
    const report = await this.getSummary(tenantId, query);
    const rows: unknown[][] = [
      ['Metric', 'Value'],
      ['Appointments Total', report.summary.appointments_total],
      ['Appointments Done', report.summary.appointments_done],
      ['Appointments No-Show', report.summary.appointments_no_show],
      ['No-Show Rate (%)', (report.summary.no_show_rate_bps / 100).toFixed(2)],
      ['Cards Opened', report.summary.cards_opened],
      ['Cards Closed', report.summary.cards_closed],
      ['Closed Revenue (minor)', report.summary.closed_revenue_minor],
      ['Outstanding Balance (minor)', report.summary.outstanding_balance_minor],
    ];
    return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  }
}

@Controller('api/v1/reports')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Get()
  @RequireTenantPermission('reports.view')
  getSummary(
    @Req() req: TenantRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reports.getSummary(req.tenantAuth!.tenantId, { from, to });
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @RequireTenantPermission('reports.export_csv')
  exportCsv(
    @Req() req: TenantRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reports.exportCsv(req.tenantAuth!.tenantId, { from, to });
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
