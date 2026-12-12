import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { canTenant } from '@counterdesk/contracts/permissions';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { TenantDbService } from '../db/tenant-db.service.js';

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) {
    return '';
  }
  const headers = Object.keys(rows[0]!);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
  ];
  return lines.join('\n');
}

@Injectable()
export class ReportsService {
  constructor(@Inject(TenantDbService) private readonly db: TenantDbService) {}

  async runReport(params: {
    tenantId: string;
    name: string;
    from?: string;
    to?: string;
  }): Promise<Array<Record<string, unknown>>> {
    const fromDate = params.from ?? new Date(Date.now() - 30 * 86400 * 1000).toISOString();
    const toDate = params.to ?? new Date().toISOString();

    return this.db.withTenant(params.tenantId, async (client) => {
      switch (params.name) {
        case 'appointments_by_day': {
          const { rows } = await client.query(
            `SELECT to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                    count(*)::int AS total,
                    count(*) FILTER (WHERE status = 'done')::int AS done,
                    count(*) FILTER (WHERE status = 'no_show')::int AS no_show
               FROM appointments
              WHERE deleted_at IS NULL AND starts_at BETWEEN $1::timestamptz AND $2::timestamptz
              GROUP BY 1
              ORDER BY 1 ASC`,
            [fromDate, toDate],
          );
          return rows;
        }
        case 'appointments_by_practitioner': {
          const { rows } = await client.query(
            `SELECT COALESCE(u.name, 'Unassigned') AS practitioner,
                    count(*)::int AS total,
                    count(*) FILTER (WHERE a.status = 'done')::int AS done
               FROM appointments a
               LEFT JOIN users u ON u.id = a.practitioner_user_id
              WHERE a.deleted_at IS NULL AND a.starts_at BETWEEN $1::timestamptz AND $2::timestamptz
              GROUP BY 1
              ORDER BY total DESC`,
            [fromDate, toDate],
          );
          return rows;
        }
        case 'no_show_rate': {
          const { rows } = await client.query(
            `SELECT count(*)::int AS total,
                    count(*) FILTER (WHERE status = 'no_show')::int AS no_shows,
                    CASE WHEN count(*) = 0 THEN 0
                         ELSE round((count(*) FILTER (WHERE status = 'no_show')::numeric / count(*)) * 100, 2)
                    END AS no_show_percent
               FROM appointments
              WHERE deleted_at IS NULL AND starts_at BETWEEN $1::timestamptz AND $2::timestamptz`,
            [fromDate, toDate],
          );
          return rows;
        }
        case 'cards_summary': {
          const { rows } = await client.query(
            `SELECT count(*) FILTER (WHERE created_at BETWEEN $1::timestamptz AND $2::timestamptz)::int AS opened_count,
                    count(*) FILTER (WHERE status = 'closed' AND closed_at BETWEEN $1::timestamptz AND $2::timestamptz)::int AS closed_count,
                    COALESCE(sum(amount_minor) FILTER (WHERE status = 'closed' AND closed_at BETWEEN $1::timestamptz AND $2::timestamptz), 0)::bigint AS closed_revenue_minor
               FROM service_cards
              WHERE deleted_at IS NULL`,
            [fromDate, toDate],
          );
          return rows.map((r) => ({
            ...r,
            closed_revenue_minor: Number((r as { closed_revenue_minor: string }).closed_revenue_minor),
          }));
        }
        case 'revenue': {
          const { rows } = await client.query(
            `SELECT to_char(received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                    method,
                    sum(amount_minor)::bigint AS collected_minor
               FROM card_payments
              WHERE received_at BETWEEN $1::timestamptz AND $2::timestamptz
              GROUP BY 1, 2
              ORDER BY 1 ASC`,
            [fromDate, toDate],
          );
          return rows.map((r) => ({
            ...r,
            collected_minor: Number((r as { collected_minor: string }).collected_minor),
          }));
        }
        case 'pending_dues': {
          const { rows } = await client.query(
            `SELECT sc.number, c.name AS customer_name, c.phone_e164,
                    sc.item, sc.status,
                    GREATEST(0, sc.amount_minor - sc.advance_minor)::bigint AS balance_minor,
                    sc.due_on
               FROM service_cards sc
               JOIN customers c ON c.id = sc.customer_id
              WHERE sc.deleted_at IS NULL
                AND sc.status <> 'closed'
                AND sc.amount_minor > sc.advance_minor
              ORDER BY balance_minor DESC`,
          );
          return rows.map((r) => ({
            ...r,
            balance_minor: Number((r as { balance_minor: string }).balance_minor),
          }));
        }
        default:
          throw new BadRequestException({
            code: 'validation_failed',
            message: `Unknown report: ${params.name}`,
            fields: { name: 'invalid' },
          });
      }
    });
  }
}

@Controller('api/v1/reports')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Get(':name')
  @RequireTenantPermission('reports.view')
  async getReport(
    @Req() req: TenantRequest,
    @Res() res: Response,
    @Param('name') name: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('format') format: 'json' | 'csv' = 'json',
  ) {
    if (format === 'csv' && !canTenant(req.tenantAuth!.role, 'reports.export_csv')) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Role lacks permission to export CSV reports',
      });
    }

    const items = await this.reports.runReport({
      tenantId: req.tenantAuth!.tenantId,
      name,
      from,
      to,
    });

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
      res.send(toCsv(items));
      return;
    }

    res.json({ report: name, items });
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
