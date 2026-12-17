import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { MasterAuthGuard, type MasterRequest } from '../auth/guards/master-auth.guard.js';
import { TenantAuthGuard, type TenantAuthContext, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type CustomerDoc,
  type DeviceDoc,
  type MessageTemplateDoc,
  type ServiceCardDoc,
} from '../db/collections.js';
import { TenantRepositoryFactory } from '../db/tenant-scoped.repository.js';
import { RealtimeBusService } from './realtime-bus.service.js';

const deviceSchema = z.object({
  platform: z.enum(['web', 'android', 'ios']),
  push_token: z.string().min(8).max(512),
});

function decodeSyncCursor(raw?: string): Date {
  if (!raw) return new Date(0);
  try {
    const iso = Buffer.from(raw, 'base64url').toString('utf8');
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) throw new Error('invalid');
    return d;
  } catch {
    throw new BadRequestException({ code: 'validation_failed', message: 'Invalid sync cursor' });
  }
}

function encodeSyncCursor(d: Date): string {
  return Buffer.from(d.toISOString(), 'utf8').toString('base64url');
}

@Injectable()
export class SyncService {
  constructor(
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
  ) {}

  async getDelta(auth: TenantAuthContext, cursorRaw?: string) {
    const since = decodeSyncCursor(cursorRaw);
    const nextCursorDate = new Date();

    const customersRepo = this.repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);
    const templatesRepo = this.repoFactory.forCollection<MessageTemplateDoc>(
      COLLECTIONS.MESSAGE_TEMPLATES,
    );

    const canViewCustomers = TENANT_PERMISSIONS[auth.role]['customers.view'] !== 'none';
    const ownApptsOnly = TENANT_PERMISSIONS[auth.role]['appointments.view'] === 'own';
    const ownCardsOnly = TENANT_PERMISSIONS[auth.role]['cards.view'] === 'own';

    const [customers, appointments, service_cards, message_templates] = await Promise.all([
      canViewCustomers
        ? customersRepo.findMany(
            auth.tenantId,
            { updated_at: { $gt: since } },
            { includeDeleted: true, sort: { updated_at: 1 }, limit: 500 },
          )
        : Promise.resolve([]),
      apptsRepo.findMany(
        auth.tenantId,
        {
          updated_at: { $gt: since },
          ...(ownApptsOnly ? { practitioner_id: auth.userId } : {}),
        },
        { includeDeleted: true, sort: { updated_at: 1 }, limit: 500 },
      ),
      cardsRepo.findMany(
        auth.tenantId,
        {
          updated_at: { $gt: since },
          ...(ownCardsOnly ? { practitioner_id: auth.userId } : {}),
        },
        { includeDeleted: true, sort: { updated_at: 1 }, limit: 500 },
      ),
      templatesRepo.findMany(
        auth.tenantId,
        { updated_at: { $gt: since } },
        { includeDeleted: true, sort: { updated_at: 1 }, limit: 50 },
      ),
    ]);

    return {
      cursor: encodeSyncCursor(nextCursorDate),
      customers: customers.map((c) => ({
        id: c._id,
        name: c.name,
        phone_e164: c.phone,
        notes: c.notes,
        version: c.version,
        updated_at: c.updated_at.toISOString(),
        deleted_at: c.deleted_at?.toISOString() ?? null,
      })),
      appointments: appointments.map((a) => ({
        id: a._id,
        customer_id: a.customer_id,
        practitioner_user_id: a.practitioner_id,
        service: a.service,
        starts_at: a.scheduled_at.toISOString(),
        price_minor: a.expected_charge_minor,
        status: a.status,
        version: a.version,
        updated_at: a.updated_at.toISOString(),
        deleted_at: a.deleted_at?.toISOString() ?? null,
      })),
      service_cards: service_cards.map((s) => ({
        id: s._id,
        number: s.card_number,
        customer_id: s.customer_id,
        practitioner_user_id: s.practitioner_id,
        item: s.item,
        status: s.status,
        amount_minor: s.total_minor,
        advance_minor: s.advance_minor,
        balance_minor: s.balance_minor,
        version: s.version,
        updated_at: s.updated_at.toISOString(),
        deleted_at: s.deleted_at?.toISOString() ?? null,
      })),
      message_templates: message_templates.map((t) => ({
        key: t.key,
        body: t.body,
        version: t.version,
        updated_at: t.updated_at.toISOString(),
      })),
    };
  }

  async registerDevice(
    auth: TenantAuthContext,
    body: { platform: 'web' | 'android' | 'ios'; push_token: string },
  ) {
    const repo = this.repoFactory.forCollection<DeviceDoc>(COLLECTIONS.DEVICES);
    const existing = await repo.findOne(
      auth.tenantId,
      { user_id: auth.userId, push_token: body.push_token },
      { includeDeleted: true },
    );
    const now = new Date();
    if (existing) {
      return { id: existing._id, platform: existing.platform, updated_at: now.toISOString() };
    }
    const doc = await repo.insertOne(auth.tenantId, {
      _id: uuidv7(),
      user_id: auth.userId,
      platform: body.platform,
      push_token: body.push_token,
      created_at: now,
      updated_at: now,
    });
    return { id: doc._id, platform: doc.platform, updated_at: doc.updated_at.toISOString() };
  }

  async unregisterDevice(auth: TenantAuthContext, id: string) {
    const repo = this.repoFactory.forCollection<DeviceDoc>(COLLECTIONS.DEVICES);
    const existing = await repo.findOne(
      auth.tenantId,
      { _id: id, user_id: auth.userId },
      { includeDeleted: true },
    );
    if (!existing) {
      throw new NotFoundException({ code: 'not_found', message: 'Device not found' });
    }
    await repo.softDeleteWithVersion(auth.tenantId, id, existing.version ?? 1);
    return { deleted: true };
  }
}

@Controller()
export class SyncController {
  constructor(
    @Inject(SyncService) private readonly sync: SyncService,
    @Inject(RealtimeBusService) private readonly bus: RealtimeBusService,
  ) {}

  @Get('api/v1/sync')
  @UseGuards(TenantAuthGuard, RateLimitGuard)
  @RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
  getSyncDelta(@Req() req: TenantRequest, @Query('cursor') cursor?: string) {
    return this.sync.getDelta(req.tenantAuth!, cursor);
  }

  @Post('api/v1/devices')
  @UseGuards(TenantAuthGuard, RateLimitGuard)
  @RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
  registerDevice(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(deviceSchema)) body: z.infer<typeof deviceSchema>,
  ) {
    return this.sync.registerDevice(req.tenantAuth!, body);
  }

  @Delete('api/v1/devices/:id')
  @UseGuards(TenantAuthGuard, RateLimitGuard)
  @RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
  unregisterDevice(@Req() req: TenantRequest, @Param('id') id: string) {
    return this.sync.unregisterDevice(req.tenantAuth!, id);
  }

  @Get('api/v1/events/stream')
  @UseGuards(TenantAuthGuard)
  streamTenantEvents(@Req() req: TenantRequest, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    res.write(`event: connected\ndata: ${JSON.stringify({ tenant_id: req.tenantAuth!.tenantId })}\n\n`);

    const unsubscribe = this.bus.subscribeTenant(req.tenantAuth!.tenantId, (event) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    });
    const heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  }

  @Get('admin/v1/events/stream')
  @UseGuards(MasterAuthGuard)
  streamMasterEvents(@Req() req: MasterRequest, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    res.write(`event: connected\ndata: ${JSON.stringify({ role: req.masterAuth!.role })}\n\n`);

    const unsubscribe = this.bus.subscribeMaster((event) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    });
    const heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  }
}

@Module({
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
