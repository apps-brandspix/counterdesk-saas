import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { AccessScope } from '@counterdesk/contracts/permissions';
import {
  decodeCursor,
  encodeCursor,
  throwVersionConflict,
} from '../common/http/concurrency.utils.js';
import { IdempotencyService } from '../common/http/idempotency.service.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { TenantDbService } from '../db/tenant-db.service.js';

export type AppointmentStatus = 'booked' | 'confirmed' | 'done' | 'cancelled' | 'no_show';

export interface AppointmentRow {
  id: string;
  tenant_id: string;
  customer_id: string;
  practitioner_user_id: string | null;
  service: string;
  starts_at: Date;
  price_minor: number;
  status: AppointmentStatus;
  notes: string | null;
  reminder_opened_at: Date | null;
  is_sample: boolean;
  created_at: Date;
  updated_at: Date;
  version: number;
  customer_name?: string;
  customer_phone_e164?: string;
  practitioner_name?: string | null;
}

@Injectable()
export class AppointmentsService {
  constructor(
    @Inject(TenantDbService) private readonly db: TenantDbService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
  ) {}

  async list(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    from?: string;
    to?: string;
    status?: AppointmentStatus;
    practitionerUserId?: string;
    limit: number;
    cursor?: string;
  }) {
    const decoded = decodeCursor(params.cursor);

    return this.db.withTenant(params.tenantId, async (client) => {
      const values: unknown[] = [params.limit + 1];
      const conditions: string[] = ['a.deleted_at IS NULL'];

      if (params.scope === 'own') {
        values.push(params.userId);
        conditions.push(`a.practitioner_user_id = $${values.length}`);
      } else if (params.practitionerUserId) {
        values.push(params.practitionerUserId);
        conditions.push(`a.practitioner_user_id = $${values.length}`);
      }

      if (params.from) {
        values.push(params.from);
        conditions.push(`a.starts_at >= $${values.length}::timestamptz`);
      }

      if (params.to) {
        values.push(params.to);
        conditions.push(`a.starts_at <= $${values.length}::timestamptz`);
      }

      if (params.status) {
        values.push(params.status);
        conditions.push(`a.status = $${values.length}`);
      }

      if (decoded) {
        values.push(decoded.ts, decoded.id);
        const pTs = values.length - 1;
        const pId = values.length;
        conditions.push(`(a.starts_at, a.id) > ($${pTs}::timestamptz, $${pId}::uuid)`);
      }

      const sql = `
        SELECT a.id, a.tenant_id, a.customer_id, a.practitioner_user_id, a.service,
               a.starts_at, a.price_minor::bigint, a.status, a.notes, a.reminder_opened_at,
               a.is_sample, a.created_at, a.updated_at, a.version,
               c.name AS customer_name, c.phone_e164 AS customer_phone_e164,
               u.name AS practitioner_name
          FROM appointments a
          JOIN customers c ON c.id = a.customer_id
          LEFT JOIN users u ON u.id = a.practitioner_user_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY a.starts_at ASC, a.id ASC
         LIMIT $1
      `;

      const { rows } = await client.query<AppointmentRow & { price_minor: string }>(sql, values);
      const hasMore = rows.length > params.limit;
      const items = (hasMore ? rows.slice(0, params.limit) : rows).map((r) => ({
        ...r,
        price_minor: Number(r.price_minor),
      }));
      const last = items[items.length - 1];
      const next_cursor = hasMore && last ? encodeCursor(last.starts_at, last.id) : null;

      return { items, next_cursor };
    });
  }

  async create(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    idempotencyKey?: string;
    body: {
      customer_id: string;
      service: string;
      starts_at: string;
      practitioner_user_id?: string | null;
      price_minor?: number;
      status?: AppointmentStatus;
      notes?: string;
    };
  }) {
    return this.db.withTenant(params.tenantId, (client) =>
      this.idempotency.runIdempotent({
        client,
        tenantId: params.tenantId,
        key: params.idempotencyKey,
        method: 'POST',
        path: '/api/v1/appointments',
        body: params.body,
        execute: async () => {
          await this.planLimits.assertWithinLimit(
            client,
            params.tenantId,
            'appointments_this_month',
          );

          const custRes = await client.query(
            'SELECT id FROM customers WHERE id = $1 AND deleted_at IS NULL',
            [params.body.customer_id],
          );
          if (custRes.rowCount === 0) {
            throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
          }

          const practitionerId =
            params.scope === 'own' ? params.userId : (params.body.practitioner_user_id ?? null);

          let doubleBookingWarning = false;
          if (practitionerId) {
            const overlap = await client.query(
              `SELECT id FROM appointments
                WHERE practitioner_user_id = $1
                  AND starts_at = $2::timestamptz
                  AND status IN ('booked', 'confirmed')
                  AND deleted_at IS NULL
                LIMIT 1`,
              [practitionerId, params.body.starts_at],
            );
            doubleBookingWarning = (overlap.rowCount ?? 0) > 0;
          }

          const { rows } = await client.query<AppointmentRow & { price_minor: string }>(
            `INSERT INTO appointments (
              id, tenant_id, customer_id, practitioner_user_id, service, starts_at, price_minor, status, notes
            ) VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7, $8, $9)
            RETURNING id, tenant_id, customer_id, practitioner_user_id, service, starts_at,
                      price_minor::bigint, status, notes, reminder_opened_at, is_sample,
                      created_at, updated_at, version`,
            [
              uuidv7(),
              params.tenantId,
              params.body.customer_id,
              practitionerId,
              params.body.service.trim(),
              params.body.starts_at,
              params.body.price_minor ?? 0,
              params.body.status ?? 'booked',
              params.body.notes?.trim() ?? null,
            ],
          );

          const created = rows[0]!;
          return {
            ...created,
            price_minor: Number(created.price_minor),
            double_booking_warning: doubleBookingWarning,
          };
        },
      }),
    );
  }

  async update(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    appointmentId: string;
    expectedVersion?: number;
    body: {
      service?: string;
      starts_at?: string;
      practitioner_user_id?: string | null;
      price_minor?: number;
      status?: AppointmentStatus;
      notes?: string | null;
    };
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const existing = await client.query<AppointmentRow & { price_minor: string }>(
        `SELECT id, tenant_id, customer_id, practitioner_user_id, service, starts_at,
                price_minor::bigint, status, notes, reminder_opened_at, is_sample,
                created_at, updated_at, version
           FROM appointments
          WHERE id = $1 AND deleted_at IS NULL`,
        [params.appointmentId],
      );
      const current = existing.rows[0];
      if (!current || (params.scope === 'own' && current.practitioner_user_id !== params.userId)) {
        throw new NotFoundException({ code: 'not_found', message: 'Appointment not found' });
      }

      if (params.expectedVersion !== undefined && current.version !== params.expectedVersion) {
        throwVersionConflict({ ...current, price_minor: Number(current.price_minor) });
      }

      const nextStartsAt = params.body.starts_at ?? current.starts_at.toISOString();
      const timeChanged =
        params.body.starts_at !== undefined &&
        new Date(params.body.starts_at).getTime() !== current.starts_at.getTime();
      const nextPractitioner =
        params.scope === 'own'
          ? current.practitioner_user_id
          : params.body.practitioner_user_id !== undefined
            ? params.body.practitioner_user_id
            : current.practitioner_user_id;

      let doubleBookingWarning = false;
      if (nextPractitioner && (timeChanged || params.body.practitioner_user_id !== undefined)) {
        const overlap = await client.query(
          `SELECT id FROM appointments
            WHERE practitioner_user_id = $1
              AND starts_at = $2::timestamptz
              AND id <> $3
              AND status IN ('booked', 'confirmed')
              AND deleted_at IS NULL
            LIMIT 1`,
          [nextPractitioner, nextStartsAt, params.appointmentId],
        );
        doubleBookingWarning = (overlap.rowCount ?? 0) > 0;
      }

      const updated = await client.query<AppointmentRow & { price_minor: string }>(
        `UPDATE appointments
            SET service = $1,
                starts_at = $2::timestamptz,
                practitioner_user_id = $3,
                price_minor = $4,
                status = $5,
                notes = $6,
                reminder_opened_at = CASE WHEN $7 THEN NULL ELSE reminder_opened_at END,
                version = version + 1
          WHERE id = $8 AND version = $9 AND deleted_at IS NULL
          RETURNING id, tenant_id, customer_id, practitioner_user_id, service, starts_at,
                    price_minor::bigint, status, notes, reminder_opened_at, is_sample,
                    created_at, updated_at, version`,
        [
          params.body.service !== undefined ? params.body.service.trim() : current.service,
          nextStartsAt,
          nextPractitioner,
          params.body.price_minor ?? Number(current.price_minor),
          params.body.status ?? current.status,
          params.body.notes !== undefined ? params.body.notes : current.notes,
          timeChanged,
          params.appointmentId,
          current.version,
        ],
      );

      if (updated.rowCount === 0) {
        const fresh = await client.query('SELECT * FROM appointments WHERE id = $1', [
          params.appointmentId,
        ]);
        throwVersionConflict(fresh.rows[0]);
      }

      const row = updated.rows[0]!;
      return {
        ...row,
        price_minor: Number(row.price_minor),
        double_booking_warning: doubleBookingWarning,
      };
    });
  }

  async softDelete(tenantId: string, appointmentId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE appointments SET deleted_at = now(), version = version + 1
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING id`,
        [appointmentId],
      );
      if (res.rowCount === 0) {
        throw new NotFoundException({ code: 'not_found', message: 'Appointment not found' });
      }
      return { deleted: true };
    });
  }

  async markReminderOpened(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    appointmentId: string;
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const res = await client.query<AppointmentRow & { price_minor: string }>(
        `UPDATE appointments
            SET reminder_opened_at = now(),
                version = version + 1
          WHERE id = $1
            AND deleted_at IS NULL
            AND ($2 = 'all' OR practitioner_user_id = $3)
          RETURNING id, tenant_id, customer_id, practitioner_user_id, service, starts_at,
                    price_minor::bigint, status, notes, reminder_opened_at, is_sample,
                    created_at, updated_at, version`,
        [params.appointmentId, params.scope, params.userId],
      );
      const row = res.rows[0];
      if (!row) {
        throw new NotFoundException({ code: 'not_found', message: 'Appointment not found' });
      }
      return { ...row, price_minor: Number(row.price_minor) };
    });
  }
}
