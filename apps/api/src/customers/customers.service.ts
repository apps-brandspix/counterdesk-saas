import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Db } from 'mongodb';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type CustomerDoc,
  type ServiceCardDoc,
  type TenantDoc,
} from '../db/collections.js';
import {
  MongoTransactionService,
  TenantRepositoryFactory,
} from '../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import { normalizePhoneE164 } from '../common/crypto/crypto.utils.js';
import { decodeCursor, encodeCursor, parsePageLimit } from '../common/http/concurrency.utils.js';
import { IdempotencyService } from '../common/http/idempotency.service.js';
import { RealtimeBusService } from '../sync/realtime-bus.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';

@Injectable()
export class CustomersService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
    @Inject(MongoTransactionService) private readonly tx: MongoTransactionService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RealtimeBusService) private readonly bus: RealtimeBusService,
  ) {}

  private customersRepo() {
    return this.repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
  }

  private async toResponse(tenantId: string, doc: CustomerDoc) {
    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);
    const [visit_count, cards] = await Promise.all([
      apptsRepo.countDocuments(tenantId, { customer_id: doc._id }),
      cardsRepo.findMany(tenantId, { customer_id: doc._id }),
    ]);
    const balance_due_minor = cards.reduce(
      (sum, c) => sum + (c.status === 'closed' ? 0 : c.balance_minor),
      0,
    );
    return {
      id: doc._id,
      tenant_id: doc.tenantId,
      name: doc.name,
      phone_e164: doc.phone,
      notes: doc.notes,
      visit_count,
      card_count: cards.length,
      balance_due_minor,
      version: doc.version,
    };
  }

  async list(tenantId: string, query: { q?: string; limit?: string; cursor?: string }) {
    const limit = parsePageLimit(query.limit, 50, 100);
    const cursor = decodeCursor(query.cursor);
    const filter: Record<string, unknown> = {};

    if (query.q?.trim()) {
      const escaped = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter['$or'] = [
        { name: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } },
      ];
    }

    if (cursor) {
      filter['$and'] = [
        ...(Array.isArray(filter['$and']) ? filter['$and'] : []),
        {
          $or: [
            { created_at: { $lt: new Date(cursor.ts) } },
            { created_at: new Date(cursor.ts), _id: { $lt: cursor.id } },
          ],
        },
      ];
    }

    const docs = await this.customersRepo().findMany(tenantId, filter, {
      sort: { created_at: -1, _id: -1 },
      limit: limit + 1,
    });

    const hasMore = docs.length > limit;
    const page = hasMore ? docs.slice(0, limit) : docs;
    const items = await Promise.all(page.map((d) => this.toResponse(tenantId, d)));
    const last = page[page.length - 1];
    const next_cursor = hasMore && last ? encodeCursor(last.created_at, last._id) : null;

    return { items, next_cursor };
  }

  async create(
    tenantId: string,
    body: { name: string; phone: string; notes?: string },
    idempotencyKey?: string,
  ) {
    return this.idempotency.runIdempotent({
      tenantId,
      key: idempotencyKey,
      method: 'POST',
      path: '/api/v1/customers',
      body,
      status: 201,
      execute: async () => {
        const tenant = await this.db
          .collection<TenantDoc>(COLLECTIONS.TENANTS)
          .findOne({ _id: tenantId, deleted_at: null });
        let phoneE164: string;
        try {
          phoneE164 = normalizePhoneE164(body.phone, tenant?.country_code ?? '91');
        } catch {
          throw new BadRequestException({
            code: 'validation_failed',
            message: 'Invalid phone number',
            fields: { phone: 'invalid' },
          });
        }

        const now = new Date();
        try {
          const doc = await this.customersRepo().insertOne(tenantId, {
            _id: uuidv7(),
            name: body.name.trim(),
            phone: phoneE164,
            email: null,
            notes: body.notes?.trim() ?? null,
            created_at: now,
            updated_at: now,
            deleted_at: null,
            version: 1,
          });
          this.bus.emitTenant(tenantId, { type: 'customer.changed', entity_id: doc._id, version: doc.version });
          return this.toResponse(tenantId, doc);
        } catch (err) {
          if (err instanceof Error && err.message.includes('E11000')) {
            throw new ConflictException({
              code: 'duplicate_phone',
              message: 'A customer with this phone number already exists',
              fields: { phone: 'duplicate' },
            });
          }
          throw err;
        }
      },
    });
  }

  async getById(tenantId: string, id: string) {
    const doc = await this.customersRepo().findById(tenantId, id);
    if (!doc) {
      throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
    }
    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);
    const [summary, appointments, cards] = await Promise.all([
      this.toResponse(tenantId, doc),
      apptsRepo.findMany(tenantId, { customer_id: id }, { sort: { scheduled_at: -1 }, limit: 50 }),
      cardsRepo.findMany(tenantId, { customer_id: id }, { sort: { created_at: -1 }, limit: 50 }),
    ]);

    return {
      ...summary,
      appointments: appointments.map((a) => ({
        id: a._id,
        service: a.service,
        starts_at: a.scheduled_at.toISOString(),
        status: a.status,
        price_minor: a.expected_charge_minor,
      })),
      cards: cards.map((c) => ({
        id: c._id,
        number: c.card_number,
        item: c.item,
        status: c.status,
        balance_minor: c.balance_minor,
      })),
    };
  }

  async update(
    tenantId: string,
    id: string,
    body: { name?: string; phone?: string; notes?: string | null },
    expectedVersion?: number,
  ) {
    const current = await this.customersRepo().findById(tenantId, id);
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
    }

    const versionToUse = expectedVersion ?? current.version;
    const updates: Partial<CustomerDoc> = {};
    if (body.name !== undefined) updates.name = body.name.trim();
    if (body.notes !== undefined) updates.notes = body.notes?.trim() ?? null;
    if (body.phone !== undefined) {
      const tenant = await this.db
        .collection<TenantDoc>(COLLECTIONS.TENANTS)
        .findOne({ _id: tenantId, deleted_at: null });
      try {
        updates.phone = normalizePhoneE164(body.phone, tenant?.country_code ?? '91');
      } catch {
        throw new BadRequestException({
          code: 'validation_failed',
          message: 'Invalid phone number',
          fields: { phone: 'invalid' },
        });
      }
    }

    try {
      const updated = await this.customersRepo().updateWithVersion(
        tenantId,
        id,
        versionToUse,
        updates,
      );
      if (!updated) {
        const latest = await this.customersRepo().findById(tenantId, id);
        throw new ConflictException({
          code: 'version_conflict',
          message: 'Record was modified by another request',
          current: latest ? await this.toResponse(tenantId, latest) : null,
        });
      }
      this.bus.emitTenant(tenantId, {
        type: 'customer.changed',
        entity_id: updated._id,
        version: updated.version,
      });
      return this.toResponse(tenantId, updated);
    } catch (err) {
      if (err instanceof Error && err.message.includes('E11000')) {
        throw new ConflictException({
          code: 'duplicate_phone',
          message: 'A customer with this phone number already exists',
          fields: { phone: 'duplicate' },
        });
      }
      throw err;
    }
  }

  async remove(tenantId: string, id: string) {
    const current = await this.customersRepo().findById(tenantId, id);
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
    }

    return this.tx.withTransaction(async (session) => {
      const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
      const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);

      const appts = await apptsRepo.findMany(tenantId, { customer_id: id }, { session });
      const cards = await cardsRepo.findMany(tenantId, { customer_id: id }, { session });

      for (const a of appts) {
        await apptsRepo.softDeleteWithVersion(tenantId, a._id, a.version, { session });
      }
      for (const c of cards) {
        await cardsRepo.softDeleteWithVersion(tenantId, c._id, c.version, { session });
      }
      await this.customersRepo().softDeleteWithVersion(tenantId, id, current.version, { session });
      this.bus.emitTenant(tenantId, { type: 'customer.changed', entity_id: id });

      return {
        deleted: true,
        appointments_deleted: appts.length,
        cards_deleted: cards.length,
      };
    });
  }
}
