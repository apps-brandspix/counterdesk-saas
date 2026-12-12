import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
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
import { CustomersService } from './customers.service.js';

const createCustomerSchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().min(8).max(20),
  notes: z.string().max(1000).optional(),
  whatsapp_opt_in: z.boolean().optional(),
});

const updateCustomerSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  phone: z.string().min(8).max(20).optional(),
  notes: z.string().max(1000).nullable().optional(),
  whatsapp_opt_in: z.boolean().optional(),
});

@Controller('api/v1/customers')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class CustomersController {
  constructor(@Inject(CustomersService) private readonly customers: CustomersService) {}

  @Get()
  @RequireTenantPermission('customers.view')
  list(
    @Req() req: TenantRequest,
    @Query('q') q?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.customers.list({
      tenantId: req.tenantAuth!.tenantId,
      q,
      limit: parsePageLimit(limitRaw),
      cursor,
    });
  }

  @Post()
  @RequireTenantPermission('customers.create')
  create(
    @Req() req: TenantRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(createCustomerSchema)) body: z.infer<typeof createCustomerSchema>,
  ) {
    return this.customers.create({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      idempotencyKey,
      body,
    });
  }

  @Get(':id')
  @RequireTenantPermission('customers.view')
  getById(@Req() req: TenantRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.getById(req.tenantAuth!.tenantId, id);
  }

  @Patch(':id')
  @RequireTenantPermission('customers.edit')
  update(
    @Req() req: TenantRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodValidationPipe(updateCustomerSchema)) body: z.infer<typeof updateCustomerSchema>,
  ) {
    return this.customers.update({
      tenantId: req.tenantAuth!.tenantId,
      customerId: id,
      userId: req.tenantAuth!.userId,
      expectedVersion: parseIfMatchVersion(ifMatch),
      body,
    });
  }

  @Delete(':id')
  @RequireTenantPermission('customers.delete')
  remove(@Req() req: TenantRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.softDelete(req.tenantAuth!.tenantId, id);
  }
}
