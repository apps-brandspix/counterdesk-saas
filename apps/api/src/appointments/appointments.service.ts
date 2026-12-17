import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import type { TenantAuthContext } from '../auth/guards/tenant-auth.guard.js';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type AppointmentStatus,
  type CustomerDoc,
} from '../db/collections.js';
import { TenantRepositoryFactory } from '../db/tenant-scoped.repository.js';
import { decodeCursor, encodeCursor, parsePageLimit } from '../common/http/concurrency.utils.js';
import { IdempotencyService } from '../common/http/idempotency.service.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { RealtimeBusService } from '../sync/realtime-bus.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';

@Injectable()
export class AppointmentsService {
  constructor(
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
    @Inject(RealtimeBusService) private readonly bus: RealtimeBusService,
  ) {}

  private repo() {
    return this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
  }

  private toResponse(doc: AppointmentDoc, doubleBookingWarning = false) {
    return {
      id: doc._id,
      tenant_id: doc.tenantId,
      customer_id: doc.customer_id,
      practitioner_user_id: doc.practitioner_id,
      service: doc.service,
      starts_at: doc.scheduled_at.toISOString(),
      price_minor: doc.expected_charge_minor,
      status: doc.status,
      notes: doc.notes,
      reminder_opened_at: doc.reminder_opened_at?.toISOString() ?? null,
      double_booking_warning: doubleBookingWarning,
      version: doc.version,
    };
  }

  private async hasDoubleBooking(
    tenantId: string,
    practitionerId: string | null,
    startsAt: Date,
    excludeId?: string,
  ): Promise<boolean> {
    if (!practitionerId) return false;
    const windowMs = 30 * 60 * 1000;
    const conflicts = await this.repo().findMany(tenantId, {
      practitioner_id: practitionerId,
      status: { $in: ['booked', 'confirmed'] },
      scheduled_at: {
        $gte: new Date(startsAt.getTime() - windowMs),
        $lte: new Date(startsAt.getTime() + windowMs),
      },
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    });
    return conflicts.length > 0;
  }

  async list(
    auth: TenantAuthContext,
    query: {
      from?: string;
      to?: string;
      status?: AppointmentStatus;
      practitioner?: string;
      limit?: string;
      cursor?: string;
    },
  ) {
    const limit = parsePageLimit(query.limit, 50, 100);
    const cursor = decodeCursor(query.cursor);
    const filter: Record<string, unknown> = {};

    const scope = TENANT_PERMISSIONS[auth.role]['appointments.view'];
    if (scope === 'own') {
      filter['practitioner_id'] = auth.userId;
    } else if (query.practitioner) {
      filter['practitioner_id'] = query.practitioner;
    }

    if (query.status) {
      filter['status'] = query.status;
    }

    if (query.from || query.to) {
      const range: Record<string, Date> = {};
      if (query.from) range['$gte'] = new Date(query.from);
      if (query.to) range['$lte'] = new Date(query.to);
      filter['scheduled_at'] = range;
    }

    if (cursor) {
      filter['$or'] = [
        { scheduled_at: { $gt: new Date(cursor.ts) } },
        { scheduled_at: new Date(cursor.ts), _id: { $gt: cursor.id } },
      ];
    }

    const docs = await this.repo().findMany(auth.tenantId, filter, {
      sort: { scheduled_at: 1, _id: 1 },
      limit: limit + 1,
    });

    const hasMore = docs.length > limit;
    const page = hasMore ? docs.slice(0, limit) : docs;
    const last = page[page.length - 1];
    return {
      items: page.map((d) => this.toResponse(d, false)),
      next_cursor: hasMore && last ? encodeCursor(last.scheduled_at, last._id) : null,
    };
  }

  async create(
    auth: TenantAuthContext,
    body: {
      customer_id: string;
      service: string;
      starts_at: string;
      practitioner_user_id?: string | null;
      price_minor?: number;
      status?: AppointmentStatus;
      notes?: string;
    },
    idempotencyKey?: string,
  ) {
    return this.idempotency.runIdempotent({
      tenantId: auth.tenantId,
      key: idempotencyKey,
      method: 'POST',
      path: '/api/v1/appointments',
      body,
      status: 201,
      execute: async () => {
        await this.planLimits.assertCanCreateAppointment(auth.tenantId);

        const customersRepo = this.repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
        const customer = await customersRepo.findById(auth.tenantId, body.customer_id);
        if (!customer) {
          throw new BadRequestException({
            code: 'validation_failed',
            message: 'Customer not found in workspace',
            fields: { customer_id: 'not_found' },
          });
        }

        const startsAt = new Date(body.starts_at);
        if (Number.isNaN(startsAt.getTime())) {
          throw new BadRequestException({
            code: 'validation_failed',
            message: 'Invalid starts_at timestamp',
          });
        }

        const practitionerId =
          TENANT_PERMISSIONS[auth.role]['appointments.create'] === 'own'
            ? auth.userId
            : (body.practitioner_user_id ?? null);

        const doubleBooking = await this.hasDoubleBooking(auth.tenantId, practitionerId, startsAt);
        const now = new Date();
        const doc = await this.repo().insertOne(auth.tenantId, {
          _id: uuidv7(),
          customer_id: customer._id,
          practitioner_id: practitionerId,
          service: body.service.trim(),
          scheduled_at: startsAt,
          status: body.status ?? 'booked',
          expected_charge_minor: body.price_minor ?? 0,
          notes: body.notes?.trim() ?? null,
          reminder_opened_at: null,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          version: 1,
        });

        this.bus.emitTenant(auth.tenantId, {
          type: 'appointment.changed',
          entity_id: doc._id,
          version: doc.version,
        });
        return this.toResponse(doc, doubleBooking);
      },
    });
  }

  async update(
    auth: TenantAuthContext,
    id: string,
    body: {
      service?: string;
      starts_at?: string;
      practitioner_user_id?: string | null;
      price_minor?: number;
      status?: AppointmentStatus;
      notes?: string | null;
    },
    expectedVersion?: number,
  ) {
    const current = await this.repo().findById(auth.tenantId, id);
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Appointment not found' });
    }

    if (
      TENANT_PERMISSIONS[auth.role]['appointments.edit'] === 'own' &&
      current.practitioner_id !== auth.userId
    ) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'You can only update your own appointments',
      });
    }

    const updates: Partial<AppointmentDoc> = {};
    if (body.service !== undefined) updates.service = body.service.trim();
    if (body.price_minor !== undefined) updates.expected_charge_minor = body.price_minor;
    if (body.status !== undefined) updates.status = body.status;
    if (body.notes !== undefined) updates.notes = body.notes?.trim() ?? null;
    if (body.practitioner_user_id !== undefined) {
      updates.practitioner_id = body.practitioner_user_id;
    }

    if (body.starts_at !== undefined) {
      const nextStarts = new Date(body.starts_at);
      if (Number.isNaN(nextStarts.getTime())) {
        throw new BadRequestException({ code: 'validation_failed', message: 'Invalid starts_at' });
      }
      if (nextStarts.getTime() !== current.scheduled_at.getTime()) {
        updates.scheduled_at = nextStarts;
        updates.reminder_opened_at = null;
      }
    }

    const updated = await this.repo().updateWithVersion(
      auth.tenantId,
      id,
      expectedVersion ?? current.version,
      updates,
    );

    if (!updated) {
      const latest = await this.repo().findById(auth.tenantId, id);
      throw new ConflictException({
        code: 'version_conflict',
        message: 'Appointment was modified by another request',
        current: latest ? this.toResponse(latest, false) : null,
      });
    }

    const doubleBooking = await this.hasDoubleBooking(
      auth.tenantId,
      updated.practitioner_id,
      updated.scheduled_at,
      updated._id,
    );
    this.bus.emitTenant(auth.tenantId, {
      type: 'appointment.changed',
      entity_id: updated._id,
      version: updated.version,
    });
    return this.toResponse(updated, doubleBooking);
  }

  async remove(auth: TenantAuthContext, id: string) {
    const current = await this.repo().findById(auth.tenantId, id);
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Appointment not found' });
    }
    await this.repo().softDeleteWithVersion(auth.tenantId, id, current.version);
    this.bus.emitTenant(auth.tenantId, { type: 'appointment.changed', entity_id: id });
    return { deleted: true };
  }

  async markReminderOpened(auth: TenantAuthContext, id: string) {
    const current = await this.repo().findById(auth.tenantId, id);
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Appointment not found' });
    }
    const updated = await this.repo().updateWithVersion(auth.tenantId, id, current.version, {
      reminder_opened_at: new Date(),
    });
    return this.toResponse(updated ?? current, false);
  }
}
