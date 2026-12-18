import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Db } from 'mongodb';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import type { TenantAuthContext } from '../auth/guards/tenant-auth.guard.js';
import {
  COLLECTIONS,
  type CardEventDoc,
  type CardStatusKey,
  type CustomerDoc,
  type PaymentMethod,
  type ServiceCardDoc,
  type TenantDoc,
} from '../db/collections.js';
import {
  MongoTransactionService,
  NumberSequenceRepository,
  TenantRepositoryFactory,
} from '../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import { ClinicCryptoService } from '../common/crypto/clinic-crypto.service.js';
import { decodeCursor, encodeCursor, parsePageLimit } from '../common/http/concurrency.utils.js';
import { IdempotencyService } from '../common/http/idempotency.service.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { RealtimeBusService } from '../sync/realtime-bus.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';

@Injectable()
export class CardsService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
    @Inject(NumberSequenceRepository) private readonly sequences: NumberSequenceRepository,
    @Inject(MongoTransactionService) private readonly tx: MongoTransactionService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
    @Inject(ClinicCryptoService) private readonly clinicCrypto: ClinicCryptoService,
    @Inject(RealtimeBusService) private readonly bus: RealtimeBusService,
  ) {}

  private cardsRepo() {
    return this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);
  }

  private eventsRepo() {
    return this.repoFactory.forAppendOnly<CardEventDoc>(COLLECTIONS.CARD_EVENTS);
  }

  private toResponse(doc: ServiceCardDoc) {
    const now = new Date();
    const overdue =
      doc.due_date !== null &&
      doc.due_date.getTime() < now.getTime() &&
      doc.status !== 'ready' &&
      doc.status !== 'closed';

    return {
      id: doc._id,
      tenant_id: doc.tenantId,
      number: doc.card_number,
      customer_id: doc.customer_id,
      practitioner_user_id: doc.practitioner_id,
      item: doc.item,
      issue: doc.issue,
      amount_minor: doc.total_minor,
      advance_minor: doc.advance_minor,
      balance_minor: doc.balance_minor,
      status: doc.status,
      overdue,
      opened_on: doc.created_at.toISOString().slice(0, 10),
      due_on: doc.due_date ? doc.due_date.toISOString().slice(0, 10) : null,
      visits_total: doc.visits_total,
      visits_used: doc.visits_used ?? 0,
      warranty_days: doc.warranty_days,
      notes: null,
      message_opened_at: doc.message_opened_at?.toISOString() ?? null,
      version: doc.version,
    };
  }

  async list(
    auth: TenantAuthContext,
    query: { status?: CardStatusKey; q?: string; limit?: string; cursor?: string },
  ) {
    const limit = parsePageLimit(query.limit, 50, 100);
    const cursor = decodeCursor(query.cursor);
    const filter: Record<string, unknown> = {};

    if (TENANT_PERMISSIONS[auth.role]['cards.view'] === 'own') {
      filter['practitioner_id'] = auth.userId;
    }

    if (query.status) {
      filter['status'] = query.status;
    }

    if (query.q?.trim()) {
      const escaped = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter['$or'] = [
        { card_number: { $regex: escaped, $options: 'i' } },
        { item: { $regex: escaped, $options: 'i' } },
        { issue: { $regex: escaped, $options: 'i' } },
      ];
    }

    if (cursor) {
      filter['$and'] = [
        {
          $or: [
            { created_at: { $lt: new Date(cursor.ts) } },
            { created_at: new Date(cursor.ts), _id: { $lt: cursor.id } },
          ],
        },
      ];
    }

    const docs = await this.cardsRepo().findMany(auth.tenantId, filter, {
      sort: { created_at: -1, _id: -1 },
      limit: limit + 1,
    });

    const hasMore = docs.length > limit;
    const page = hasMore ? docs.slice(0, limit) : docs;
    const last = page[page.length - 1];
    return {
      items: page.map((d) => this.toResponse(d)),
      next_cursor: hasMore && last ? encodeCursor(last.created_at, last._id) : null,
    };
  }

  async create(
    auth: TenantAuthContext,
    body: {
      customer_id: string;
      practitioner_user_id?: string | null;
      item: string;
      issue?: string;
      amount_minor?: number;
      advance_minor?: number;
      advance_method?: PaymentMethod;
      due_on?: string | null;
      visits_total?: number | null;
      warranty_days?: number | null;
      notes?: string;
    },
    idempotencyKey?: string,
  ) {
    return this.idempotency.runIdempotent({
      tenantId: auth.tenantId,
      key: idempotencyKey,
      method: 'POST',
      path: '/api/v1/cards',
      body,
      status: 201,
      execute: async () => {
        await this.planLimits.assertCanCreateCard(auth.tenantId);

        const customersRepo = this.repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
        const customer = await customersRepo.findById(auth.tenantId, body.customer_id);
        if (!customer) {
          throw new BadRequestException({
            code: 'validation_failed',
            message: 'Customer not found in workspace',
            fields: { customer_id: 'not_found' },
          });
        }

        const tenant = await this.db
          .collection<TenantDoc>(COLLECTIONS.TENANTS)
          .findOne({ _id: auth.tenantId, deleted_at: null });
        const prefix = tenant?.card_prefix ?? 'RC';
        const isClinic = tenant?.business_type_key === 'clinic';

        const totalMinor = body.amount_minor ?? 0;
        const advanceMinor = body.advance_minor ?? 0;
        const balanceMinor = Math.max(0, totalMinor - advanceMinor);

        return this.tx.withTransaction(async (session) => {
          const { cardNumber } = await this.sequences.allocateNext(auth.tenantId, prefix, session);
          const now = new Date();
          const cardId = uuidv7();
          const practitionerId =
            auth.role === 'practitioner' ? auth.userId : (body.practitioner_user_id ?? null);

          const card = await this.cardsRepo().insertOne(
            auth.tenantId,
            {
              _id: cardId,
              customer_id: customer._id,
              practitioner_id: practitionerId,
              card_number: cardNumber,
              item: body.item.trim(),
              issue: body.issue?.trim() ?? '',
              status: 'new',
              total_minor: totalMinor,
              advance_minor: advanceMinor,
              balance_minor: balanceMinor,
              due_date: body.due_on ? new Date(`${body.due_on}T23:59:59.999Z`) : null,
              warranty_days: body.warranty_days ?? null,
              visits_total: body.visits_total ?? null,
              visits_used: body.visits_total !== undefined && body.visits_total !== null ? 0 : null,
              message_opened_at: null,
              created_at: now,
              updated_at: now,
              deleted_at: null,
              version: 1,
            },
            { session },
          );

          await this.eventsRepo().insertOne(
            auth.tenantId,
            {
              _id: uuidv7(),
              card_id: cardId,
              type: 'created',
              actor_id: auth.userId,
              payload: { card_number: cardNumber, status: 'new' },
              created_at: now,
            },
            { session },
          );

          if (advanceMinor > 0) {
            await this.eventsRepo().insertOne(
              auth.tenantId,
              {
                _id: uuidv7(),
                card_id: cardId,
                type: 'payment_added',
                actor_id: auth.userId,
                payload: {
                  amount_minor: advanceMinor,
                  method: body.advance_method ?? 'cash',
                  note: 'Advance at intake',
                },
                created_at: now,
              },
              { session },
            );
          }

          if (body.notes?.trim()) {
            await this.eventsRepo().insertOne(
              auth.tenantId,
              {
                _id: uuidv7(),
                card_id: cardId,
                type: 'note_added',
                actor_id: auth.userId,
                payload: { note: this.clinicCrypto.encryptField(isClinic, body.notes.trim()) },
                created_at: now,
              },
              { session },
            );
          }

          this.bus.emitTenant(auth.tenantId, {
            type: 'card.changed',
            entity_id: card._id,
            version: card.version,
          });
          return this.toResponse(card);
        });
      },
    });
  }

  async getById(auth: TenantAuthContext, id: string) {
    const doc = await this.cardsRepo().findById(auth.tenantId, id);
    if (!doc) {
      throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
    }
    if (
      TENANT_PERMISSIONS[auth.role]['cards.view'] === 'own' &&
      doc.practitioner_id !== auth.userId
    ) {
      throw new ForbiddenException({ code: 'forbidden', message: 'Access denied' });
    }

    const events = await this.eventsRepo().findMany(
      auth.tenantId,
      { card_id: id },
      { sort: { created_at: 1 } },
    );

    const decryptedEvents = events.map((e) => {
      if (e.type === 'note_added' && typeof e.payload['note'] === 'string') {
        return {
          id: e._id,
          type: e.type,
          actor_id: e.actor_id,
          payload: { ...e.payload, note: this.clinicCrypto.decryptField(e.payload['note']) },
          created_at: e.created_at.toISOString(),
        };
      }
      return {
        id: e._id,
        type: e.type,
        actor_id: e.actor_id,
        payload: e.payload,
        created_at: e.created_at.toISOString(),
      };
    });

    const payments = decryptedEvents
      .filter((e) => e.type === 'payment_added')
      .map((e) => ({
        id: e.id,
        amount_minor: Number(e.payload['amount_minor'] ?? 0),
        method: String(e.payload['method'] ?? 'cash'),
        note: e.payload['note'] ? String(e.payload['note']) : null,
        created_at: e.created_at,
      }));

    return {
      ...this.toResponse(doc),
      events: decryptedEvents,
      payments,
    };
  }

  async update(
    auth: TenantAuthContext,
    id: string,
    body: {
      item?: string;
      issue?: string | null;
      amount_minor?: number;
      due_on?: string | null;
      visits_total?: number | null;
      warranty_days?: number | null;
      practitioner_user_id?: string | null;
    },
    expectedVersion?: number,
  ) {
    const current = await this.cardsRepo().findById(auth.tenantId, id);
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
    }
    if (
      TENANT_PERMISSIONS[auth.role]['cards.edit'] === 'own' &&
      current.practitioner_id !== auth.userId
    ) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'You can only update your own cards',
      });
    }
    if (
      body.amount_minor !== undefined &&
      body.amount_minor < current.total_minor &&
      TENANT_PERMISSIONS[auth.role]['cards.refund_discount'] === 'none'
    ) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Role lacks permission to apply discounts or reduce card totals',
      });
    }

    const updates: Partial<ServiceCardDoc> = {};
    if (body.item !== undefined) updates.item = body.item.trim();
    if (body.issue !== undefined) updates.issue = body.issue?.trim() ?? '';
    if (body.due_on !== undefined) {
      updates.due_date = body.due_on ? new Date(`${body.due_on}T23:59:59.999Z`) : null;
    }
    if (body.visits_total !== undefined) updates.visits_total = body.visits_total;
    if (body.warranty_days !== undefined) updates.warranty_days = body.warranty_days;
    if (body.practitioner_user_id !== undefined) updates.practitioner_id = body.practitioner_user_id;
    if (body.amount_minor !== undefined) {
      updates.total_minor = body.amount_minor;
      updates.balance_minor = Math.max(0, body.amount_minor - current.advance_minor);
    }

    const updated = await this.cardsRepo().updateWithVersion(
      auth.tenantId,
      id,
      expectedVersion ?? current.version,
      updates,
    );
    if (!updated) {
      const latest = await this.cardsRepo().findById(auth.tenantId, id);
      throw new ConflictException({
        code: 'version_conflict',
        message: 'Service card was modified by another request',
        current: latest ? this.toResponse(latest) : null,
      });
    }
    return this.toResponse(updated);
  }

  async remove(auth: TenantAuthContext, id: string) {
    const current = await this.cardsRepo().findById(auth.tenantId, id);
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
    }
    await this.cardsRepo().softDeleteWithVersion(auth.tenantId, id, current.version);
    return { deleted: true };
  }

  async changeStatus(
    auth: TenantAuthContext,
    id: string,
    status: CardStatusKey,
    expectedVersion?: number,
  ) {
    return this.tx.withTransaction(async (session) => {
      const current = await this.cardsRepo().findById(auth.tenantId, id, { session });
      if (!current) {
        throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
      }
      if (
        TENANT_PERMISSIONS[auth.role]['cards.change_status'] === 'own' &&
        current.practitioner_id !== auth.userId
      ) {
        throw new ForbiddenException({
          code: 'forbidden',
          message: 'You can only update status on your own cards',
        });
      }

      const updated = await this.cardsRepo().updateWithVersion(
        auth.tenantId,
        id,
        expectedVersion ?? current.version,
        { status, message_opened_at: null },
        { session },
      );

      if (!updated) {
        throw new ConflictException({
          code: 'version_conflict',
          message: 'Service card was modified by another request',
        });
      }

      await this.eventsRepo().insertOne(
        auth.tenantId,
        {
          _id: uuidv7(),
          card_id: id,
          type: 'status_changed',
          actor_id: auth.userId,
          payload: { from: current.status, to: status },
          created_at: new Date(),
        },
        { session },
      );

      this.bus.emitTenant(auth.tenantId, {
        type: 'card.changed',
        entity_id: updated._id,
        version: updated.version,
      });
      return this.toResponse(updated);
    });
  }

  async addPayment(
    auth: TenantAuthContext,
    id: string,
    body: { amount_minor: number; method: PaymentMethod; note?: string },
    expectedVersion?: number,
  ) {
    if (!Number.isInteger(body.amount_minor) || body.amount_minor <= 0) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Payment amount_minor must be a positive integer',
      });
    }

    return this.tx.withTransaction(async (session) => {
      const current = await this.cardsRepo().findById(auth.tenantId, id, { session });
      if (!current) {
        throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
      }
      if (
        TENANT_PERMISSIONS[auth.role]['cards.record_payment'] === 'own' &&
        current.practitioner_id !== auth.userId
      ) {
        throw new ForbiddenException({
          code: 'forbidden',
          message: 'You can only record payments on your own cards',
        });
      }

      const nextAdvance = current.advance_minor + body.amount_minor;
      const nextBalance = Math.max(0, current.total_minor - nextAdvance);

      const updated = await this.cardsRepo().updateWithVersion(
        auth.tenantId,
        id,
        expectedVersion ?? current.version,
        { advance_minor: nextAdvance, balance_minor: nextBalance },
        { session },
      );

      if (!updated) {
        throw new ConflictException({
          code: 'version_conflict',
          message: 'Service card was modified by another request',
        });
      }

      await this.eventsRepo().insertOne(
        auth.tenantId,
        {
          _id: uuidv7(),
          card_id: id,
          type: 'payment_added',
          actor_id: auth.userId,
          payload: {
            amount_minor: body.amount_minor,
            method: body.method,
            note: body.note?.trim() ?? null,
          },
          created_at: new Date(),
        },
        { session },
      );

      this.bus.emitTenant(auth.tenantId, {
        type: 'card.changed',
        entity_id: updated._id,
        version: updated.version,
      });
      return this.toResponse(updated);
    });
  }

  async adjustVisits(
    auth: TenantAuthContext,
    id: string,
    delta = 1,
    expectedVersion?: number,
  ) {
    return this.tx.withTransaction(async (session) => {
      const current = await this.cardsRepo().findById(auth.tenantId, id, { session });
      if (!current) {
        throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
      }
      if (
        TENANT_PERMISSIONS[auth.role]['cards.adjust_visits'] === 'own' &&
        current.practitioner_id !== auth.userId
      ) {
        throw new ForbiddenException({
          code: 'forbidden',
          message: 'You can only adjust visits on your own cards',
        });
      }
      if (current.visits_total === null) {
        throw new BadRequestException({
          code: 'validation_failed',
          message: 'This service card does not track visits',
        });
      }

      const nextUsed = (current.visits_used ?? 0) + delta;
      if (nextUsed < 0 || nextUsed > current.visits_total) {
        throw new BadRequestException({
          code: 'validation_failed',
          message: `visits_used must stay between 0 and ${current.visits_total}`,
        });
      }

      const updated = await this.cardsRepo().updateWithVersion(
        auth.tenantId,
        id,
        expectedVersion ?? current.version,
        { visits_used: nextUsed },
        { session },
      );
      if (!updated) {
        throw new ConflictException({
          code: 'version_conflict',
          message: 'Service card was modified by another request',
        });
      }

      await this.eventsRepo().insertOne(
        auth.tenantId,
        {
          _id: uuidv7(),
          card_id: id,
          type: 'visit_used',
          actor_id: auth.userId,
          payload: { delta, visits_used: nextUsed, visits_total: current.visits_total },
          created_at: new Date(),
        },
        { session },
      );

      this.bus.emitTenant(auth.tenantId, {
        type: 'card.changed',
        entity_id: updated._id,
        version: updated.version,
      });
      return this.toResponse(updated);
    });
  }

  async addNote(auth: TenantAuthContext, id: string, note: string) {
    const current = await this.cardsRepo().findById(auth.tenantId, id);
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
    }
    if (
      TENANT_PERMISSIONS[auth.role]['cards.add_note'] === 'own' &&
      current.practitioner_id !== auth.userId
    ) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'You can only add notes to your own cards',
      });
    }
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: auth.tenantId, deleted_at: null });
    const isClinic = tenant?.business_type_key === 'clinic';

    const event = await this.eventsRepo().insertOne(auth.tenantId, {
      _id: uuidv7(),
      card_id: id,
      type: 'note_added',
      actor_id: auth.userId,
      payload: { note: this.clinicCrypto.encryptField(isClinic, note.trim()) },
      created_at: new Date(),
    });

    return {
      id: event._id,
      type: event.type,
      actor_id: event.actor_id,
      payload: { note: note.trim() },
      created_at: event.created_at.toISOString(),
    };
  }
}
