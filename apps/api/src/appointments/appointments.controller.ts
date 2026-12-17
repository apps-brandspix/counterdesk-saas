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
import type { AppointmentStatus } from '../db/collections.js';
import { AppointmentsService } from './appointments.service.js';

const appointmentStatusSchema = z.enum(['booked', 'confirmed', 'done', 'cancelled', 'no_show']);

const createAppointmentSchema = z.object({
  customer_id: z.string().uuid(),
  service: z.string().min(1).max(200),
  starts_at: z.string().min(1),
  practitioner_user_id: z.string().uuid().nullable().optional(),
  price_minor: z.number().int().min(0).optional(),
  status: appointmentStatusSchema.optional(),
  notes: z.string().max(1000).optional(),
});

const updateAppointmentSchema = z.object({
  service: z.string().min(1).max(200).optional(),
  starts_at: z.string().min(1).optional(),
  practitioner_user_id: z.string().uuid().nullable().optional(),
  price_minor: z.number().int().min(0).optional(),
  status: appointmentStatusSchema.optional(),
  notes: z.string().max(1000).nullable().optional(),
});

@Controller('api/v1/appointments')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class AppointmentsController {
  constructor(
    @Inject(AppointmentsService) private readonly appointments: AppointmentsService,
  ) {}

  @Get()
  @RequireTenantPermission('appointments.view')
  list(
    @Req() req: TenantRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: AppointmentStatus,
    @Query('practitioner') practitioner?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.appointments.list(req.tenantAuth!, {
      from,
      to,
      status,
      practitioner,
      limit,
      cursor,
    });
  }

  @Post()
  @RequireTenantPermission('appointments.create')
  create(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(createAppointmentSchema))
    body: z.infer<typeof createAppointmentSchema>,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.appointments.create(req.tenantAuth!, body, idempotencyKey);
  }

  @Patch(':id')
  @RequireTenantPermission('appointments.edit')
  update(
    @Req() req: TenantRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAppointmentSchema))
    body: z.infer<typeof updateAppointmentSchema>,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.appointments.update(req.tenantAuth!, id, body, parseIfMatchVersion(ifMatch));
  }

  @Delete(':id')
  @RequireTenantPermission('appointments.delete')
  remove(@Req() req: TenantRequest, @Param('id') id: string) {
    return this.appointments.remove(req.tenantAuth!, id);
  }

  @Post(':id/reminder-opened')
  @HttpCode(200)
  @RequireTenantPermission('messages.open_whatsapp')
  markReminderOpened(@Req() req: TenantRequest, @Param('id') id: string) {
    return this.appointments.markReminderOpened(req.tenantAuth!, id);
  }
}
