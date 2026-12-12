import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { normalizePhoneE164 } from '../common/crypto/crypto.utils.js';
import {
  decodeCursor,
  encodeCursor,
  throwVersionConflict,
} from '../common/http/concurrency.utils.js';
import { IdempotencyService } from '../common/http/idempotency.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { TenantDbService } from '../db/tenant-db.service.js';

export interface CustomerRow {
  id: string;
  tenant_id: string;
  name: string;
  phone_e164: string;
  notes: string | null;
  whatsapp_opt_in_at: Date | null;
  is_sample: boolean;
  created_at: Date;
  updated_at: Date;
  version: number;
  visit_count?: number;
  card_count?: number;
  last_visit_at?: Date | null;
  balance_due_minor?: number;
}

@Injectable()
export class CustomersService {
  constructor(
    @Inject(TenantDbService) private readonly db: TenantDbService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
  ) {}

  async list(params: { tenantId: string; q?: string; limit: number; cursor?: string }) {
    const decoded = decodeCursor(params.cursor);
    const search = params.q?.trim() ?? '';

    return this.db.withTenant(params.tenantId, async (client) => {
      const values: unknown[] = [params.limit + 1];
      const conditions: string[] = ['c.deleted_at IS NULL'];

      if (search) {
        values.push(`%${search}%`);
        const p = values.length;
        conditions.push(`(c.name ILIKE $${p} OR c.phone_e164 ILIKE $${p})`);
      }

      if (decoded) {
        values.push(decoded.ts, decoded.id);
        const pTs = values.length - 1;
        const pId = values.length;
        conditions.push(`(c.created_at, c.id) < ($${pTs}::timestamptz, $${pId}::uuid)`);
      }

      const sql = `
        SELECT c.id, c.tenant_id, c.name, c.phone_e164, c.notes, c.whatsapp_opt_in_at,
               c.is_sample, c.created_at, c.updated_at, c.version,
               COALESCE(a.visit_count, 0)::int AS visit_count,
               COALESCE(sc.card_count, 0)::int AS card_count,
               a.last_visit_at,
               COALESCE(sc.balance_due_minor, 0)::bigint AS balance_due_minor
          FROM customers c
          LEFT JOIN LATERAL (
            SELECT count(*) FILTER (WHERE status = 'done') AS visit_count,
                   max(starts_at) FILTER (WHERE status = 'done') AS last_visit_at
              FROM appointments
             WHERE customer_id = c.id AND deleted_at IS NULL
          ) a ON true
          LEFT JOIN LATERAL (
            SELECT count(*) AS card_count,
                   COALESCE(sum(GREATEST(0, amount_minor - advance_minor)) FILTER (WHERE status <> 'closed'), 0) AS balance_due_minor
              FROM service_cards
             WHERE customer_id = c.id AND deleted_at IS NULL
          ) sc ON true
         WHERE ${conditions.join(' AND ')}
         ORDER BY c.created_at DESC, c.id DESC
         LIMIT $1
      `;

      const { rows } = await client.query<CustomerRow & { balance_due_minor: string }>(sql, values);
      const hasMore = rows.length > params.limit;
      const items = (hasMore ? rows.slice(0, params.limit) : rows).map((r) => ({
        ...r,
        balance_due_minor: Number(r.balance_due_minor ?? 0),
      }));
      const last = items[items.length - 1];
      const next_cursor = hasMore && last ? encodeCursor(last.created_at, last.id) : null;

      return { items, next_cursor };
    });
  }

  async create(params: {
    tenantId: string;
    userId: string;
    idempotencyKey?: string;
    body: {
      name: string;
      phone: string;
      notes?: string;
      whatsapp_opt_in?: boolean;
    };
  }) {
    return this.db.withTenant(params.tenantId, (client) =>
      this.idempotency.runIdempotent({
        client,
        tenantId: params.tenantId,
        key: params.idempotencyKey,
        method: 'POST',
        path: '/api/v1/customers',
        body: params.body,
        execute: async () => {
          const tenantRes = await client.query<{ country_code: string }>(
            'SELECT country_code FROM tenants WHERE id = $1',
            [params.tenantId],
          );
          const countryCode = tenantRes.rows[0]?.country_code ?? '91';

          let phoneE164: string;
          try {
            phoneE164 = normalizePhoneE164(params.body.phone, countryCode);
          } catch {
            throw new BadRequestException({
              code: 'validation_failed',
              message: 'Invalid phone number',
              fields: { phone: 'invalid' },
            });
          }

          try {
            const { rows } = await client.query<CustomerRow>(
              `INSERT INTO customers (
                id, tenant_id, name, phone_e164, notes, whatsapp_opt_in_at, whatsapp_opt_in_by_user_id
              ) VALUES ($1, $2, $3, $4, $5, $6, $7)
              RETURNING id, tenant_id, name, phone_e164, notes, whatsapp_opt_in_at, is_sample, created_at, updated_at, version`,
              [
                uuidv7(),
                params.tenantId,
                params.body.name.trim(),
                phoneE164,
                params.body.notes?.trim() ?? null,
                params.body.whatsapp_opt_in ? new Date().toISOString() : null,
                params.body.whatsapp_opt_in ? params.userId : null,
              ],
            );
            return rows[0]!;
          } catch (err: unknown) {
            if ((err as { code?: string }).code === '23505') {
              throw new ConflictException({
                code: 'customer_phone_exists',
                message: 'A customer with this phone number already exists',
                fields: { phone: 'duplicate' },
              });
            }
            throw err;
          }
        },
      }),
    );
  }

  async getById(tenantId: string, customerId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const { rows } = await client.query<CustomerRow>(
        `SELECT id, tenant_id, name, phone_e164, notes, whatsapp_opt_in_at, is_sample, created_at, updated_at, version
           FROM customers
          WHERE id = $1 AND deleted_at IS NULL`,
        [customerId],
      );
      const customer = rows[0];
      if (!customer) {
        throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
      }

      const appts = await client.query(
        `SELECT id, service, starts_at, practitioner_user_id, price_minor, status, notes, reminder_opened_at, version
           FROM appointments
          WHERE customer_id = $1 AND deleted_at IS NULL
          ORDER BY starts_at DESC
          LIMIT 25`,
        [customerId],
      );
      const cards = await client.query(
        `SELECT id, number, item, amount_minor, advance_minor, status, opened_on, due_on, version
           FROM service_cards
          WHERE customer_id = $1 AND deleted_at IS NULL
          ORDER BY created_at DESC
          LIMIT 25`,
        [customerId],
      );

      return {
        ...customer,
        appointments: appts.rows,
        service_cards: cards.rows,
      };
    });
  }

  async update(params: {
    tenantId: string;
    customerId: string;
    userId: string;
    expectedVersion?: number;
    body: { name?: string; phone?: string; notes?: string | null; whatsapp_opt_in?: boolean };
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const existing = await client.query<CustomerRow>(
        `SELECT id, tenant_id, name, phone_e164, notes, whatsapp_opt_in_at, is_sample, created_at, updated_at, version
           FROM customers
          WHERE id = $1 AND deleted_at IS NULL`,
        [params.customerId],
      );
      const current = existing.rows[0];
      if (!current) {
        throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
      }

      if (params.expectedVersion !== undefined && current.version !== params.expectedVersion) {
        throwVersionConflict(current);
      }

      let phoneE164 = current.phone_e164;
      if (params.body.phone !== undefined) {
        const tenantRes = await client.query<{ country_code: string }>(
          'SELECT country_code FROM tenants WHERE id = $1',
          [params.tenantId],
        );
        try {
          phoneE164 = normalizePhoneE164(
            params.body.phone,
            tenantRes.rows[0]?.country_code ?? '91',
          );
        } catch {
          throw new BadRequestException({
            code: 'validation_failed',
            message: 'Invalid phone number',
            fields: { phone: 'invalid' },
          });
        }
      }

      const nextName = params.body.name !== undefined ? params.body.name.trim() : current.name;
      const nextNotes = params.body.notes !== undefined ? params.body.notes : current.notes;
      const nextOptInAt =
        params.body.whatsapp_opt_in === true
          ? current.whatsapp_opt_in_at ?? new Date()
          : params.body.whatsapp_opt_in === false
            ? null
            : current.whatsapp_opt_in_at;

      try {
        const updated = await client.query<CustomerRow>(
          `UPDATE customers
              SET name = $1,
                  phone_e164 = $2,
                  notes = $3,
                  whatsapp_opt_in_at = $4,
                  whatsapp_opt_in_by_user_id = CASE WHEN $5::boolean IS TRUE THEN $6::uuid ELSE whatsapp_opt_in_by_user_id END,
                  version = version + 1
            WHERE id = $7 AND version = $8 AND deleted_at IS NULL
            RETURNING id, tenant_id, name, phone_e164, notes, whatsapp_opt_in_at, is_sample, created_at, updated_at, version`,
          [
            nextName,
            phoneE164,
            nextNotes,
            nextOptInAt,
            params.body.whatsapp_opt_in === true,
            params.userId,
            params.customerId,
            current.version,
          ],
        );
        if (updated.rowCount === 0) {
          const fresh = await client.query<CustomerRow>(
            'SELECT id, tenant_id, name, phone_e164, notes, whatsapp_opt_in_at, is_sample, created_at, updated_at, version FROM customers WHERE id = $1',
            [params.customerId],
          );
          throwVersionConflict(fresh.rows[0]);
        }
        return updated.rows[0]!;
      } catch (err: unknown) {
        if ((err as { code?: string }).code === '23505') {
          throw new ConflictException({
            code: 'customer_phone_exists',
            message: 'Another customer already uses this phone number',
            fields: { phone: 'duplicate' },
          });
        }
        throw err;
      }
    });
  }

  async softDelete(tenantId: string, customerId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const custRes = await client.query(
        `UPDATE customers SET deleted_at = now(), version = version + 1
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING id`,
        [customerId],
      );
      if (custRes.rowCount === 0) {
        throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
      }

      const apptRes = await client.query(
        `UPDATE appointments SET deleted_at = now(), version = version + 1
          WHERE customer_id = $1 AND deleted_at IS NULL`,
        [customerId],
      );
      const cardRes = await client.query(
        `UPDATE service_cards SET deleted_at = now(), version = version + 1
          WHERE customer_id = $1 AND deleted_at IS NULL`,
        [customerId],
      );

      return {
        deleted: true,
        appointments_deleted: apptRes.rowCount ?? 0,
        cards_deleted: cardRes.rowCount ?? 0,
      };
    });
  }
}
