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
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { parseIfMatchVersion, parsePageLimit } from '../common/http/concurrency.utils.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { AppointmentsService, type AppointmentStatus } from './appointments.service.js';

const appointmentStatusEnum = z.enum(['booked', 'confirmed', 'done', 'cancelled', 'no_show']);

const createAppointmentSchema = z.object({
  customer_id: z.string().uuid(),
  service: z.string().min(1).max(160),
  starts_at: z.string().datetime(),
  practitioner_user_id: z.string().uuid().nullable().optional(),
  price_minor: z.number().int().min(0).optional(),
  status: appointmentStatusEnum.optional(),
  notes: z.string().max(1000).optional(),
});

const updateAppointmentSchema = z.object({
  service: z.string().min(1).max(160).optional(),
  starts_at: z.string().datetime().optional(),
  practitioner_user_id: z.string().uuid().nullable().optional(),
  price_minor: z.number().int().min(0).optional(),
  status: appointmentStatusEnum.optional(),
  notes: z.string().max(1000).nullable().optional(),
});

@Controller('api/v1/appointments')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class AppointmentsController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  @Get()
  @RequireTenantPermission('appointments.view')
  list(
    @Req() req: TenantRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: AppointmentStatus,
    @Query('practitioner') practitionerUserId?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.appointments.list({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      from,
      to,
      status,
      practitionerUserId,
      limit: parsePageLimit(limitRaw),
      cursor,
    });
  }

  @Post()
  @RequireTenantPermission('appointments.create')
  create(
    @Req() req: TenantRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(createAppointmentSchema))
    body: z.infer<typeof createAppointmentSchema>,
  ) {
    return this.appointments.create({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      idempotencyKey,
      body,
    });
  }

  @Patch(':id')
  @RequireTenantPermission('appointments.edit')
  update(
    @Req() req: TenantRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodValidationPipe(updateAppointmentSchema))
    body: z.infer<typeof updateAppointmentSchema>,
  ) {
    return this.appointments.update({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      appointmentId: id,
      expectedVersion: parseIfMatchVersion(ifMatch),
      body,
    });
  }

  @Delete(':id')
  @RequireTenantPermission('appointments.delete')
  remove(@Req() req: TenantRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.softDelete(req.tenantAuth!.tenantId, id);
  }

  @Post(':id/reminder-opened')
  @HttpCode(200)
  @RequireTenantPermission('messages.open_whatsapp')
  markReminderOpened(@Req() req: TenantRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.appointments.markReminderOpened({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      appointmentId: id,
    });
  }
}
