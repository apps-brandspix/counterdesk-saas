import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { CardStatusKey } from '@counterdesk/contracts/domain';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { parseIfMatchVersion, parsePageLimit } from '../common/http/concurrency.utils.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { CardsService } from './cards.service.js';

const cardStatusEnum = z.enum(['new', 'working', 'waiting', 'ready', 'closed']);
const paymentMethodEnum = z.enum(['cash', 'upi', 'card', 'bank', 'other']);

const createCardSchema = z.object({
  customer_id: z.string().uuid(),
  practitioner_user_id: z.string().uuid().nullable().optional(),
  item: z.string().min(1).max(160),
  issue: z.string().max(1000).optional(),
  amount_minor: z.number().int().min(0).optional(),
  advance_minor: z.number().int().min(0).optional(),
  advance_method: paymentMethodEnum.optional(),
  opened_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  due_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  visits_total: z.number().int().min(0).nullable().optional(),
  warranty_days: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(1000).optional(),
});

const updateCardSchema = z.object({
  item: z.string().min(1).max(160).optional(),
  issue: z.string().max(1000).nullable().optional(),
  amount_minor: z.number().int().min(0).optional(),
  due_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  visits_total: z.number().int().min(0).nullable().optional(),
  warranty_days: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  practitioner_user_id: z.string().uuid().nullable().optional(),
});

const changeStatusSchema = z.object({
  status: cardStatusEnum,
  note: z.string().max(500).optional(),
});

const adjustVisitsSchema = z.object({
  delta: z.number().int().refine((v) => v !== 0, 'delta must be non-zero'),
  note: z.string().max(500).optional(),
});

const recordPaymentSchema = z.object({
  amount_minor: z.number().int().positive(),
  method: paymentMethodEnum.default('cash'),
  reference: z.string().max(120).optional(),
  note: z.string().max(500).optional(),
});

const addNoteSchema = z.object({
  note: z.string().min(1).max(1000),
});

@Controller('api/v1/cards')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class CardsController {
  constructor(@Inject(CardsService) private readonly cards: CardsService) {}

  @Get()
  @RequireTenantPermission('cards.view')
  list(
    @Req() req: TenantRequest,
    @Query('status') status?: CardStatusKey,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.cards.list({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      status,
      q,
      limit: parsePageLimit(limitRaw),
      cursor,
    });
  }

  @Post()
  @RequireTenantPermission('cards.create')
  create(
    @Req() req: TenantRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(createCardSchema)) body: z.infer<typeof createCardSchema>,
  ) {
    return this.cards.create({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      idempotencyKey,
      body,
    });
  }

  @Get(':id')
  @RequireTenantPermission('cards.view')
  getById(@Req() req: TenantRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.cards.getById({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      cardId: id,
    });
  }

  @Patch(':id')
  @RequireTenantPermission('cards.edit')
  update(
    @Req() req: TenantRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodValidationPipe(updateCardSchema)) body: z.infer<typeof updateCardSchema>,
  ) {
    return this.cards.update({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      cardId: id,
      expectedVersion: parseIfMatchVersion(ifMatch),
      body,
    });
  }

  @Post(':id/status')
  @HttpCode(200)
  @RequireTenantPermission('cards.change_status')
  changeStatus(
    @Req() req: TenantRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(changeStatusSchema)) body: z.infer<typeof changeStatusSchema>,
  ) {
    return this.cards.changeStatus({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      cardId: id,
      status: body.status,
      note: body.note,
      idempotencyKey,
    });
  }

  @Post(':id/visits')
  @HttpCode(200)
  @RequireTenantPermission('cards.adjust_visits')
  adjustVisits(
    @Req() req: TenantRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(adjustVisitsSchema)) body: z.infer<typeof adjustVisitsSchema>,
  ) {
    return this.cards.adjustVisits({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      cardId: id,
      delta: body.delta,
      note: body.note,
      idempotencyKey,
    });
  }

  @Post(':id/payments')
  @RequireTenantPermission('cards.record_payment')
  recordPayment(
    @Req() req: TenantRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(recordPaymentSchema)) body: z.infer<typeof recordPaymentSchema>,
  ) {
    return this.cards.recordPayment({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      cardId: id,
      idempotencyKey,
      body,
    });
  }

  @Post(':id/notes')
  @RequireTenantPermission('cards.add_note')
  addNote(
    @Req() req: TenantRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(addNoteSchema)) body: z.infer<typeof addNoteSchema>,
  ) {
    return this.cards.addNote({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      cardId: id,
      note: body.note,
    });
  }

  @Post(':id/notify-opened')
  @HttpCode(200)
  @RequireTenantPermission('messages.open_whatsapp')
  markNotifyOpened(@Req() req: TenantRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.cards.markNotifyOpened({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      cardId: id,
    });
  }

  @Delete(':id')
  @RequireTenantPermission('cards.delete')
  remove(@Req() req: TenantRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.cards.softDelete(req.tenantAuth!.tenantId, id);
  }
}
