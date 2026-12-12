import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { BillingService } from './billing.service.js';

const checkoutSchema = z.object({
  plan_code: z.string().min(2).max(40),
  billing_period: z.enum(['month', 'year']).default('month'),
  coupon_code: z.string().max(40).optional(),
});

@Controller('api/v1/billing')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class BillingController {
  constructor(@Inject(BillingService) private readonly billing: BillingService) {}

  @Get('plans')
  @RequireTenantPermission('billing.view', { allowWhenSuspended: true })
  listPlans() {
    return this.billing.listPlans();
  }

  @Get('subscription')
  @RequireTenantPermission('billing.view', { allowWhenSuspended: true })
  getSubscription(@Req() req: TenantRequest) {
    return this.billing.getSubscriptionOverview(req.tenantAuth!.tenantId);
  }

  @Post('checkout')
  @RequireTenantPermission('billing.manage', { allowWhenSuspended: true })
  createCheckout(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(checkoutSchema)) body: z.infer<typeof checkoutSchema>,
  ) {
    return this.billing.createCheckout({
      tenantId: req.tenantAuth!.tenantId,
      planCode: body.plan_code,
      billingPeriod: body.billing_period,
      couponCode: body.coupon_code,
    });
  }

  @Post('portal')
  @RequireTenantPermission('billing.manage', { allowWhenSuspended: true })
  createPortal(@Req() req: TenantRequest) {
    return this.billing.createPortal(req.tenantAuth!.tenantId);
  }

  @Get('invoices')
  @RequireTenantPermission('billing.view', { allowWhenSuspended: true })
  listInvoices(@Req() req: TenantRequest) {
    return this.billing.listInvoices(req.tenantAuth!.tenantId);
  }

  @Get('invoices/:id/pdf')
  @RequireTenantPermission('billing.view', { allowWhenSuspended: true })
  async downloadInvoicePdf(
    @Req() req: TenantRequest,
    @Res() res: Response,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { filename, pdf } = await this.billing.getInvoicePdf(req.tenantAuth!.tenantId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdf);
  }
}
