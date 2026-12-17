import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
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
import { CustomersService } from './customers.service.js';

const createCustomerSchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().min(6).max(20),
  notes: z.string().max(1000).optional(),
  whatsapp_opt_in: z.boolean().optional(),
});

const updateCustomerSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  phone: z.string().min(6).max(20).optional(),
  notes: z.string().max(1000).nullable().optional(),
  whatsapp_opt_in: z.boolean().optional(),
});

@Controller('api/v1/customers')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class CustomersController {
  constructor(@Inject(CustomersService) private readonly customers: CustomersService) {}

  @Get()
  @RequireTenantPermission('customers.view')
  list(
    @Req() req: TenantRequest,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.customers.list(req.tenantAuth!.tenantId, { q, limit, cursor });
  }

  @Post()
  @RequireTenantPermission('customers.create')
  create(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(createCustomerSchema)) body: z.infer<typeof createCustomerSchema>,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.customers.create(req.tenantAuth!.tenantId, body, idempotencyKey);
  }

  @Get(':id')
  @RequireTenantPermission('customers.view')
  getById(@Req() req: TenantRequest, @Param('id') id: string) {
    return this.customers.getById(req.tenantAuth!.tenantId, id);
  }

  @Patch(':id')
  @RequireTenantPermission('customers.edit')
  update(
    @Req() req: TenantRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCustomerSchema)) body: z.infer<typeof updateCustomerSchema>,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.customers.update(
      req.tenantAuth!.tenantId,
      id,
      body,
      parseIfMatchVersion(ifMatch),
    );
  }

  @Delete(':id')
  @RequireTenantPermission('customers.delete')
  remove(@Req() req: TenantRequest, @Param('id') id: string) {
    return this.customers.remove(req.tenantAuth!.tenantId, id);
  }
}
