import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  computeCardBalance,
  isCardOverdue,
  type CardStatusKey,
} from '@counterdesk/contracts/domain';
import type { AccessScope } from '@counterdesk/contracts/permissions';
import { ClinicCryptoService } from '../common/crypto/clinic-crypto.service.js';
import {
  decodeCursor,
  encodeCursor,
  throwVersionConflict,
} from '../common/http/concurrency.utils.js';
import { IdempotencyService } from '../common/http/idempotency.service.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { TenantDbService } from '../db/tenant-db.service.js';

interface RawCardRow {
  id: string;
  tenant_id: string;
  number: string;
  customer_id: string;
  practitioner_user_id: string | null;
  item: string;
  issue: string | null;
  amount_minor: string;
  advance_minor: string;
  status: CardStatusKey;
  opened_on: Date | string;
  due_on: Date | string | null;
  closed_at: Date | null;
  visits_total: number | null;
  visits_used: number;
  warranty_days: number | null;
  notes: string | null;
  notify_opened_at: Date | null;
  is_sample: boolean;
  created_at: Date;
  updated_at: Date;
  version: number;
  customer_name?: string;
  customer_phone_e164?: string;
  practitioner_name?: string | null;
}

@Injectable()
export class CardsService {
  constructor(
    @Inject(TenantDbService) private readonly db: TenantDbService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
    @Inject(ClinicCryptoService) private readonly clinicCrypto: ClinicCryptoService,
  ) {}

  private formatCard(row: RawCardRow) {
    const amountMinor = Number(row.amount_minor);
    const advanceMinor = Number(row.advance_minor);
    return {
      ...row,
      issue: this.clinicCrypto.decryptField(row.issue),
      notes: this.clinicCrypto.decryptField(row.notes),
      amount_minor: amountMinor,
      advance_minor: advanceMinor,
      balance_minor: computeCardBalance(amountMinor, advanceMinor),
      overdue: isCardOverdue(row.due_on, row.status),
    };
  }

  async list(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    status?: CardStatusKey;
    q?: string;
    limit: number;
    cursor?: string;
  }) {
    const decoded = decodeCursor(params.cursor);
    const search = params.q?.trim() ?? '';

    return this.db.withTenant(params.tenantId, async (client) => {
      const values: unknown[] = [params.limit + 1];
      const conditions: string[] = ['sc.deleted_at IS NULL'];

      if (params.scope === 'own') {
        values.push(params.userId);
        conditions.push(`sc.practitioner_user_id = $${values.length}`);
      }

      if (params.status) {
        values.push(params.status);
        conditions.push(`sc.status = $${values.length}`);
      }

      if (search) {
        values.push(`%${search}%`);
        const p = values.length;
        conditions.push(`(sc.number ILIKE $${p} OR sc.item ILIKE $${p} OR c.name ILIKE $${p})`);
      }

      if (decoded) {
        values.push(decoded.ts, decoded.id);
        const pTs = values.length - 1;
        const pId = values.length;
        conditions.push(`(sc.created_at, sc.id) < ($${pTs}::timestamptz, $${pId}::uuid)`);
      }

      const sql = `
        SELECT sc.id, sc.tenant_id, sc.number, sc.customer_id, sc.practitioner_user_id,
               sc.item, sc.issue, sc.amount_minor::bigint, sc.advance_minor::bigint,
               sc.status, sc.opened_on, sc.due_on, sc.closed_at,
               sc.visits_total, sc.visits_used, sc.warranty_days, sc.notes,
               sc.notify_opened_at, sc.is_sample, sc.created_at, sc.updated_at, sc.version,
               c.name AS customer_name, c.phone_e164 AS customer_phone_e164,
               u.name AS practitioner_name
          FROM service_cards sc
          JOIN customers c ON c.id = sc.customer_id
          LEFT JOIN users u ON u.id = sc.practitioner_user_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY sc.created_at DESC, sc.id DESC
         LIMIT $1
      `;

      const { rows } = await client.query<RawCardRow>(sql, values);
      const hasMore = rows.length > params.limit;
      const items = (hasMore ? rows.slice(0, params.limit) : rows).map((r) => this.formatCard(r));
      const last = items[items.length - 1];
      const next_cursor = hasMore && last ? encodeCursor(last.created_at, last.id) : null;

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
      practitioner_user_id?: string | null;
      item: string;
      issue?: string;
      amount_minor?: number;
      advance_minor?: number;
      advance_method?: 'cash' | 'upi' | 'card' | 'bank' | 'other';
      opened_on?: string;
      due_on?: string | null;
      visits_total?: number | null;
      warranty_days?: number | null;
      notes?: string;
    };
  }) {
    return this.db.withTenant(params.tenantId, (client) =>
      this.idempotency.runIdempotent({
        client,
        tenantId: params.tenantId,
        key: params.idempotencyKey,
        method: 'POST',
        path: '/api/v1/cards',
        body: params.body,
        execute: async () => {
          await this.planLimits.assertWithinLimit(client, params.tenantId, 'open_cards');

          const custRes = await client.query(
            'SELECT id FROM customers WHERE id = $1 AND deleted_at IS NULL',
            [params.body.customer_id],
          );
          if (custRes.rowCount === 0) {
            throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
          }

          const tenantMeta = await client.query<{ card_prefix: string; bt_key: string }>(
            `SELECT t.card_prefix, bt.key AS bt_key
               FROM tenants t
               JOIN business_types bt ON bt.id = t.business_type_id
              WHERE t.id = $1`,
            [params.tenantId],
          );
          const prefix = tenantMeta.rows[0]?.card_prefix ?? 'SC';
          const isClinic = tenantMeta.rows[0]?.bt_key === 'clinic';

          const cardNumber = await this.db.allocateCardNumber(client, params.tenantId, prefix);
          const cardId = uuidv7();
          const practitionerId =
            params.scope === 'own' ? params.userId : (params.body.practitioner_user_id ?? null);

          const amountMinor = params.body.amount_minor ?? 0;
          const advanceMinor = params.body.advance_minor ?? 0;

          const { rows } = await client.query<RawCardRow>(
            `INSERT INTO service_cards (
              id, tenant_id, number, customer_id, practitioner_user_id, item, issue,
              amount_minor, advance_minor, status, opened_on, due_on,
              visits_total, visits_used, warranty_days, notes
            ) VALUES (
              $1, $2, $3, $4, $5, $6, $7,
              $8, $9, 'new', COALESCE($10::date, CURRENT_DATE), $11::date,
              $12, 0, $13, $14
            )
            RETURNING id, tenant_id, number, customer_id, practitioner_user_id, item, issue,
                      amount_minor::bigint, advance_minor::bigint, status, opened_on, due_on,
                      closed_at, visits_total, visits_used, warranty_days, notes,
                      notify_opened_at, is_sample, created_at, updated_at, version`,
            [
              cardId,
              params.tenantId,
              cardNumber,
              params.body.customer_id,
              practitionerId,
              params.body.item.trim(),
              this.clinicCrypto.encryptField(isClinic, params.body.issue?.trim() ?? null),
              amountMinor,
              advanceMinor,
              params.body.opened_on ?? null,
              params.body.due_on ?? null,
              params.body.visits_total ?? null,
              params.body.warranty_days ?? null,
              this.clinicCrypto.encryptField(isClinic, params.body.notes?.trim() ?? null),
            ],
          );

          await client.query(
            `INSERT INTO card_events (id, tenant_id, card_id, type, from_value, to_value, by_user_id)
             VALUES ($1, $2, $3, 'status_change', NULL, 'new', $4)`,
            [uuidv7(), params.tenantId, cardId, params.userId],
          );

          if (advanceMinor > 0) {
            const paymentId = uuidv7();
            await client.query(
              `INSERT INTO card_payments (id, tenant_id, card_id, amount_minor, method, is_advance, received_by_user_id)
               VALUES ($1, $2, $3, $4, $5, true, $6)`,
              [
                paymentId,
                params.tenantId,
                cardId,
                advanceMinor,
                params.body.advance_method ?? 'cash',
                params.userId,
              ],
            );
            await client.query(
              `INSERT INTO card_events (id, tenant_id, card_id, type, amount_minor, payment_id, note, by_user_id)
               VALUES ($1, $2, $3, 'payment', $4, $5, 'Advance payment', $6)`,
              [uuidv7(), params.tenantId, cardId, advanceMinor, paymentId, params.userId],
            );
          }

          return this.formatCard(rows[0]!);
        },
      }),
    );
  }

  async getById(params: { tenantId: string; userId: string; scope: AccessScope; cardId: string }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const { rows } = await client.query<RawCardRow>(
        `SELECT sc.id, sc.tenant_id, sc.number, sc.customer_id, sc.practitioner_user_id,
                sc.item, sc.issue, sc.amount_minor::bigint, sc.advance_minor::bigint,
                sc.status, sc.opened_on, sc.due_on, sc.closed_at,
                sc.visits_total, sc.visits_used, sc.warranty_days, sc.notes,
                sc.notify_opened_at, sc.is_sample, sc.created_at, sc.updated_at, sc.version,
                c.name AS customer_name, c.phone_e164 AS customer_phone_e164
           FROM service_cards sc
           JOIN customers c ON c.id = sc.customer_id
          WHERE sc.id = $1 AND sc.deleted_at IS NULL`,
        [params.cardId],
      );

      const card = rows[0];
      if (!card || (params.scope === 'own' && card.practitioner_user_id !== params.userId)) {
        throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
      }

      const payments = await client.query(
        `SELECT cp.id, cp.amount_minor::bigint, cp.method, cp.reference, cp.note, cp.is_advance,
                cp.received_by_user_id, u.name AS received_by_name, cp.received_at
           FROM card_payments cp
           JOIN users u ON u.id = cp.received_by_user_id
          WHERE cp.card_id = $1
          ORDER BY cp.received_at DESC`,
        [params.cardId],
      );
      const events = await client.query(
        `SELECT ce.id, ce.type, ce.from_value, ce.to_value, ce.amount_minor::bigint,
                ce.payment_id, ce.note, ce.by_user_id, u.name AS by_user_name, ce.created_at
           FROM card_events ce
           JOIN users u ON u.id = ce.by_user_id
          WHERE ce.card_id = $1
          ORDER BY ce.created_at DESC`,
        [params.cardId],
      );

      return {
        ...this.formatCard(card),
        payments: payments.rows.map((p) => ({
          ...p,
          amount_minor: Number(p.amount_minor),
        })),
        events: events.rows.map((e) => ({
          ...e,
          amount_minor: e.amount_minor !== null ? Number(e.amount_minor) : null,
        })),
      };
    });
  }

  async update(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    cardId: string;
    expectedVersion?: number;
    body: {
      item?: string;
      issue?: string | null;
      amount_minor?: number;
      due_on?: string | null;
      visits_total?: number | null;
      warranty_days?: number | null;
      notes?: string | null;
      practitioner_user_id?: string | null;
    };
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const existing = await client.query<RawCardRow>(
        `SELECT id, tenant_id, number, customer_id, practitioner_user_id, item, issue,
                amount_minor::bigint, advance_minor::bigint, status, opened_on, due_on,
                closed_at, visits_total, visits_used, warranty_days, notes,
                notify_opened_at, is_sample, created_at, updated_at, version
           FROM service_cards
          WHERE id = $1 AND deleted_at IS NULL`,
        [params.cardId],
      );
      const current = existing.rows[0];
      if (!current || (params.scope === 'own' && current.practitioner_user_id !== params.userId)) {
        throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
      }

      if (current.status === 'closed') {
        throw new BadRequestException({
          code: 'card_closed',
          message: 'Closed service cards cannot be edited',
        });
      }

      if (params.expectedVersion !== undefined && current.version !== params.expectedVersion) {
        throwVersionConflict(this.formatCard(current));
      }

      const nextVisitsTotal =
        params.body.visits_total !== undefined ? params.body.visits_total : current.visits_total;
      if (nextVisitsTotal !== null && current.visits_used > nextVisitsTotal) {
        throw new BadRequestException({
          code: 'validation_failed',
          message: 'visits_total cannot be less than visits_used',
          fields: { visits_total: 'too_small' },
        });
      }

      const isClinic = await this.clinicCrypto.isClinicTenant(client, params.tenantId);

      const nextIssue =
        params.body.issue !== undefined
          ? this.clinicCrypto.encryptField(isClinic, params.body.issue)
          : current.issue;
      const nextNotes =
        params.body.notes !== undefined
          ? this.clinicCrypto.encryptField(isClinic, params.body.notes)
          : current.notes;

      const updated = await client.query<RawCardRow>(
        `UPDATE service_cards
            SET item = $1,
                issue = $2,
                amount_minor = $3,
                due_on = $4::date,
                visits_total = $5,
                warranty_days = $6,
                notes = $7,
                practitioner_user_id = $8,
                version = version + 1
          WHERE id = $9 AND version = $10 AND deleted_at IS NULL
          RETURNING id, tenant_id, number, customer_id, practitioner_user_id, item, issue,
                    amount_minor::bigint, advance_minor::bigint, status, opened_on, due_on,
                    closed_at, visits_total, visits_used, warranty_days, notes,
                    notify_opened_at, is_sample, created_at, updated_at, version`,
        [
          params.body.item !== undefined ? params.body.item.trim() : current.item,
          nextIssue,
          params.body.amount_minor ?? Number(current.amount_minor),
          params.body.due_on !== undefined ? params.body.due_on : current.due_on,
          nextVisitsTotal,
          params.body.warranty_days !== undefined
            ? params.body.warranty_days
            : current.warranty_days,
          nextNotes,
          params.scope === 'own'
            ? current.practitioner_user_id
            : params.body.practitioner_user_id !== undefined
              ? params.body.practitioner_user_id
              : current.practitioner_user_id,
          params.cardId,
          current.version,
        ],
      );

      if (updated.rowCount === 0) {
        const fresh = await client.query<RawCardRow>('SELECT * FROM service_cards WHERE id = $1', [
          params.cardId,
        ]);
        throwVersionConflict(fresh.rows[0] ? this.formatCard(fresh.rows[0]) : null);
      }

      return this.formatCard(updated.rows[0]!);
    });
  }

  async changeStatus(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    cardId: string;
    status: CardStatusKey;
    note?: string;
    idempotencyKey?: string;
  }) {
    return this.db.withTenant(params.tenantId, (client) =>
      this.idempotency.runIdempotent({
        client,
        tenantId: params.tenantId,
        key: params.idempotencyKey,
        method: 'POST',
        path: `/api/v1/cards/${params.cardId}/status`,
        body: { status: params.status, note: params.note },
        status: 200,
        execute: async () => {
          const existing = await client.query<RawCardRow>(
            `SELECT id, practitioner_user_id, status FROM service_cards WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
            [params.cardId],
          );
          const current = existing.rows[0];
          if (
            !current ||
            (params.scope === 'own' && current.practitioner_user_id !== params.userId)
          ) {
            throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
          }

          const updated = await client.query<RawCardRow>(
            `UPDATE service_cards
                SET status = $1,
                    closed_at = CASE WHEN $1 = 'closed' THEN now() ELSE NULL END,
                    notify_opened_at = NULL,
                    version = version + 1
              WHERE id = $2
              RETURNING id, tenant_id, number, customer_id, practitioner_user_id, item, issue,
                        amount_minor::bigint, advance_minor::bigint, status, opened_on, due_on,
                        closed_at, visits_total, visits_used, warranty_days, notes,
                        notify_opened_at, is_sample, created_at, updated_at, version`,
            [params.status, params.cardId],
          );

          await client.query(
            `INSERT INTO card_events (id, tenant_id, card_id, type, from_value, to_value, note, by_user_id)
             VALUES ($1, $2, $3, 'status_change', $4, $5, $6, $7)`,
            [
              uuidv7(),
              params.tenantId,
              params.cardId,
              current.status,
              params.status,
              params.note?.trim() ?? null,
              params.userId,
            ],
          );

          return this.formatCard(updated.rows[0]!);
        },
      }),
    );
  }

  async adjustVisits(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    cardId: string;
    delta: number;
    note?: string;
    idempotencyKey?: string;
  }) {
    return this.db.withTenant(params.tenantId, (client) =>
      this.idempotency.runIdempotent({
        client,
        tenantId: params.tenantId,
        key: params.idempotencyKey,
        method: 'POST',
        path: `/api/v1/cards/${params.cardId}/visits`,
        body: { delta: params.delta, note: params.note },
        status: 200,
        execute: async () => {
          const existing = await client.query<{
            id: string;
            practitioner_user_id: string | null;
            visits_used: number;
            visits_total: number | null;
          }>(
            `SELECT id, practitioner_user_id, visits_used, visits_total
               FROM service_cards
              WHERE id = $1 AND deleted_at IS NULL
              FOR UPDATE`,
            [params.cardId],
          );
          const current = existing.rows[0];
          if (
            !current ||
            (params.scope === 'own' && current.practitioner_user_id !== params.userId)
          ) {
            throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
          }

          if (current.visits_total === null) {
            throw new BadRequestException({
              code: 'validation_failed',
              message: 'This service card does not track visits',
            });
          }

          const nextUsed = current.visits_used + params.delta;
          if (nextUsed < 0 || nextUsed > current.visits_total) {
            throw new BadRequestException({
              code: 'visits_exceeded',
              message: `visits_used (${nextUsed}) must remain between 0 and visits_total (${current.visits_total})`,
              fields: { delta: 'out_of_range' },
            });
          }

          const updated = await client.query<RawCardRow>(
            `UPDATE service_cards
                SET visits_used = $1,
                    version = version + 1
              WHERE id = $2
              RETURNING id, tenant_id, number, customer_id, practitioner_user_id, item, issue,
                        amount_minor::bigint, advance_minor::bigint, status, opened_on, due_on,
                        closed_at, visits_total, visits_used, warranty_days, notes,
                        notify_opened_at, is_sample, created_at, updated_at, version`,
            [nextUsed, params.cardId],
          );

          await client.query(
            `INSERT INTO card_events (id, tenant_id, card_id, type, from_value, to_value, note, by_user_id)
             VALUES ($1, $2, $3, 'visit', $4, $5, $6, $7)`,
            [
              uuidv7(),
              params.tenantId,
              params.cardId,
              String(current.visits_used),
              String(nextUsed),
              params.note?.trim() ?? null,
              params.userId,
            ],
          );

          return this.formatCard(updated.rows[0]!);
        },
      }),
    );
  }

  async recordPayment(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    cardId: string;
    idempotencyKey?: string;
    body: {
      amount_minor: number;
      method: 'cash' | 'upi' | 'card' | 'bank' | 'other';
      reference?: string;
      note?: string;
    };
  }) {
    return this.db.withTenant(params.tenantId, (client) =>
      this.idempotency.runIdempotent({
        client,
        tenantId: params.tenantId,
        key: params.idempotencyKey,
        method: 'POST',
        path: `/api/v1/cards/${params.cardId}/payments`,
        body: params.body,
        status: 201,
        execute: async () => {
          const existing = await client.query<{
            id: string;
            practitioner_user_id: string | null;
            status: CardStatusKey;
          }>(
            `SELECT id, practitioner_user_id, status
               FROM service_cards
              WHERE id = $1 AND deleted_at IS NULL
              FOR UPDATE`,
            [params.cardId],
          );
          const current = existing.rows[0];
          if (
            !current ||
            (params.scope === 'own' && current.practitioner_user_id !== params.userId)
          ) {
            throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
          }

          const paymentId = uuidv7();
          const paymentRes = await client.query(
            `INSERT INTO card_payments (id, tenant_id, card_id, amount_minor, method, reference, note, is_advance, received_by_user_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, false, $8)
             RETURNING id, amount_minor::bigint, method, reference, note, is_advance, received_by_user_id, received_at`,
            [
              paymentId,
              params.tenantId,
              params.cardId,
              params.body.amount_minor,
              params.body.method,
              params.body.reference?.trim() ?? null,
              params.body.note?.trim() ?? null,
              params.userId,
            ],
          );

          const cardRes = await client.query<RawCardRow>(
            `UPDATE service_cards
                SET advance_minor = advance_minor + $1,
                    version = version + 1
              WHERE id = $2
              RETURNING id, tenant_id, number, customer_id, practitioner_user_id, item, issue,
                        amount_minor::bigint, advance_minor::bigint, status, opened_on, due_on,
                        closed_at, visits_total, visits_used, warranty_days, notes,
                        notify_opened_at, is_sample, created_at, updated_at, version`,
            [params.body.amount_minor, params.cardId],
          );

          await client.query(
            `INSERT INTO card_events (id, tenant_id, card_id, type, amount_minor, payment_id, note, by_user_id)
             VALUES ($1, $2, $3, 'payment', $4, $5, $6, $7)`,
            [
              uuidv7(),
              params.tenantId,
              params.cardId,
              params.body.amount_minor,
              paymentId,
              params.body.note?.trim() ?? null,
              params.userId,
            ],
          );

          const pRow = paymentRes.rows[0] as Record<string, unknown>;
          return {
            payment: { ...pRow, amount_minor: Number(pRow['amount_minor']) },
            card: this.formatCard(cardRes.rows[0]!),
          };
        },
      }),
    );
  }

  async addNote(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    cardId: string;
    note: string;
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const existing = await client.query<{ practitioner_user_id: string | null }>(
        'SELECT practitioner_user_id FROM service_cards WHERE id = $1 AND deleted_at IS NULL',
        [params.cardId],
      );
      const current = existing.rows[0];
      if (!current || (params.scope === 'own' && current.practitioner_user_id !== params.userId)) {
        throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
      }

      const { rows } = await client.query(
        `INSERT INTO card_events (id, tenant_id, card_id, type, note, by_user_id)
         VALUES ($1, $2, $3, 'note', $4, $5)
         RETURNING id, type, note, by_user_id, created_at`,
        [uuidv7(), params.tenantId, params.cardId, params.note.trim(), params.userId],
      );
      return rows[0]!;
    });
  }

  async markNotifyOpened(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    cardId: string;
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const res = await client.query<RawCardRow>(
        `UPDATE service_cards
            SET notify_opened_at = now(),
                version = version + 1
          WHERE id = $1
            AND deleted_at IS NULL
            AND ($2 = 'all' OR practitioner_user_id = $3)
          RETURNING id, tenant_id, number, customer_id, practitioner_user_id, item, issue,
                    amount_minor::bigint, advance_minor::bigint, status, opened_on, due_on,
                    closed_at, visits_total, visits_used, warranty_days, notes,
                    notify_opened_at, is_sample, created_at, updated_at, version`,
        [params.cardId, params.scope, params.userId],
      );
      const row = res.rows[0];
      if (!row) {
        throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
      }
      return this.formatCard(row);
    });
  }

  async softDelete(tenantId: string, cardId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE service_cards SET deleted_at = now(), version = version + 1
          WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
        [cardId],
      );
      if (res.rowCount === 0) {
        throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
      }
      return { deleted: true };
    });
  }
}
