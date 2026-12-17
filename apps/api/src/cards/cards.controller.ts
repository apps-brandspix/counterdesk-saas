import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { parseIfMatchVersion } from '../common/http/concurrency.utils.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { CardStatusKey } from '../db/collections.js';
import { CardsService } from './cards.service.js';

const cardStatusSchema = z.enum(['new', 'working', 'waiting', 'ready', 'closed']);
const paymentMethodSchema = z.enum(['cash', 'upi', 'card', 'bank', 'other']);

const createCardSchema = z.object({
  customer_id: z.string().uuid(),
  practitioner_user_id: z.string().uuid().nullable().optional(),
  item: z.string().min(1).max(200),
  issue: z.string().max(1000).optional(),
  amount_minor: z.number().int().min(0).optional(),
  advance_minor: z.number().int().min(0).optional(),
  advance_method: paymentMethodSchema.optional(),
  opened_on: z.string().optional(),
  due_on: z.string().nullable().optional(),
  visits_total: z.number().int().min(1).nullable().optional(),
  warranty_days: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(1000).optional(),
});

const updateCardSchema = z.object({
  item: z.string().min(1).max(200).optional(),
  issue: z.string().max(1000).nullable().optional(),
  amount_minor: z.number().int().min(0).optional(),
  due_on: z.string().nullable().optional(),
  visits_total: z.number().int().min(1).nullable().optional(),
  warranty_days: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  practitioner_user_id: z.string().uuid().nullable().optional(),
});

const statusSchema = z.object({
  status: cardStatusSchema,
});

const paymentSchema = z.object({
  amount_minor: z.number().int().positive(),
  method: paymentMethodSchema,
  note: z.string().max(500).optional(),
});

const visitsSchema = z.object({
  delta: z.number().int().min(-10).max(10).default(1),
});

const noteSchema = z.object({
  note: z.string().min(1).max(1000),
});

@Controller('api/v1/cards')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class CardsController {
  constructor(@Inject(CardsService) private readonly cards: CardsService) {}

  @Get()
  @RequireTenantPermission('cards.view')
  list(
    @Req() req: TenantRequest,
    @Query('status') status?: CardStatusKey,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.cards.list(req.tenantAuth!, { status, q, limit, cursor });
  }

  @Post()
  @RequireTenantPermission('cards.create')
  create(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(createCardSchema)) body: z.infer<typeof createCardSchema>,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.cards.create(req.tenantAuth!, body, idempotencyKey);
  }

  @Get(':id')
  @RequireTenantPermission('cards.view')
  getById(@Req() req: TenantRequest, @Param('id') id: string) {
    return this.cards.getById(req.tenantAuth!, id);
  }

  @Patch(':id')
  @RequireTenantPermission('cards.edit')
  update(
    @Req() req: TenantRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCardSchema)) body: z.infer<typeof updateCardSchema>,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.cards.update(req.tenantAuth!, id, body, parseIfMatchVersion(ifMatch));
  }

  @Delete(':id')
  @RequireTenantPermission('cards.delete')
  remove(@Req() req: TenantRequest, @Param('id') id: string) {
    return this.cards.remove(req.tenantAuth!, id);
  }

  @Post(':id/status')
  @HttpCode(200)
  @RequireTenantPermission('cards.change_status')
  changeStatus(
    @Req() req: TenantRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(statusSchema)) body: z.infer<typeof statusSchema>,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.cards.changeStatus(
      req.tenantAuth!,
      id,
      body.status,
      parseIfMatchVersion(ifMatch),
    );
  }

  @Post(':id/payments')
  @HttpCode(200)
  @RequireTenantPermission('cards.record_payment')
  addPayment(
    @Req() req: TenantRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(paymentSchema)) body: z.infer<typeof paymentSchema>,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.cards.addPayment(req.tenantAuth!, id, body, parseIfMatchVersion(ifMatch));
  }

  @Post(':id/visits')
  @HttpCode(200)
  @RequireTenantPermission('cards.adjust_visits')
  adjustVisits(
    @Req() req: TenantRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(visitsSchema)) body: z.infer<typeof visitsSchema>,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.cards.adjustVisits(req.tenantAuth!, id, body.delta, parseIfMatchVersion(ifMatch));
  }

  @Post(':id/notes')
  @HttpCode(200)
  @RequireTenantPermission('cards.add_note')
  addNote(
    @Req() req: TenantRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(noteSchema)) body: z.infer<typeof noteSchema>,
  ) {
    return this.cards.addNote(req.tenantAuth!, id, body.note);
  }
}
