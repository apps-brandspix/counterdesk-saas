import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { BillingService } from './billing.service.js';

const checkoutSchema = z.object({
  plan_code: z.string().min(1),
  billing_period: z.enum(['month', 'year']).optional(),
  coupon_code: z.string().optional(),
});

@Controller('api/v1/billing')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class BillingController {
  constructor(@Inject(BillingService) private readonly billing: BillingService) {}

  @Get('plans')
  @RequireTenantPermission('billing.view')
  listPlans() {
    return this.billing.listPlans();
  }

  @Get('subscription')
  @RequireTenantPermission('billing.view')
  getSubscription(@Req() req: TenantRequest) {
    return this.billing.getSubscription(req.tenantAuth!.tenantId);
  }

  @Post('checkout')
  @RequireTenantPermission('billing.manage')
  createCheckout(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(checkoutSchema)) body: z.infer<typeof checkoutSchema>,
  ) {
    return this.billing.createCheckout(req.tenantAuth!.tenantId, body);
  }

  @Post('portal')
  @RequireTenantPermission('billing.manage')
  createPortal(@Req() req: TenantRequest) {
    return this.billing.createPortal(req.tenantAuth!.tenantId);
  }

  @Get('invoices')
  @RequireTenantPermission('billing.view')
  listInvoices(@Req() req: TenantRequest) {
    return this.billing.listInvoices(req.tenantAuth!.tenantId);
  }

  @Get('invoices/:id/pdf')
  @RequireTenantPermission('billing.view')
  async downloadInvoicePdf(
    @Req() req: TenantRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const pdf = await this.billing.getInvoicePdf(req.tenantAuth!.tenantId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${id}.pdf"`);
    res.send(pdf);
  }
}
