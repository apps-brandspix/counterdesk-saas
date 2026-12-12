import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { MasterAuthGuard, type MasterRequest } from '../auth/guards/master-auth.guard.js';
import {
  MasterPermissionGuard,
  RequirePlatformPermission,
} from '../auth/guards/master-permission.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { parsePageLimit } from '../common/http/concurrency.utils.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { AdminOpsService } from './admin-ops.service.js';

const createPlanSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(80),
  price_monthly_minor: z.number().int().min(0),
  price_yearly_minor: z.number().int().min(0),
  currency: z.string().length(3).default('INR'),
  trial_days: z.number().int().min(0).max(90).default(14),
  limits: z.record(z.unknown()).default({}),
  features: z.record(z.unknown()).default({}),
});

const updatePlanSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  price_monthly_minor: z.number().int().min(0).optional(),
  price_yearly_minor: z.number().int().min(0).optional(),
  trial_days: z.number().int().min(0).max(90).optional(),
  limits: z.record(z.unknown()).optional(),
  features: z.record(z.unknown()).optional(),
  active: z.boolean().optional(),
});

const updateSubSchema = z.object({
  plan_id: z.string().uuid().optional(),
  status: z.enum(['trial', 'active', 'past_due', 'suspended', 'cancelled']).optional(),
});

const offlineInvoiceSchema = z.object({
  tenant_id: z.string().uuid(),
  amount_minor: z.number().int().positive(),
  reference: z.string().min(2).max(120),
  plan_name: z.string().max(80).optional(),
});

const refundSchema = z.object({
  amount_minor: z.number().int().positive(),
  reason: z.string().min(3).max(300),
});

const createCouponSchema = z.object({
  code: z.string().min(2).max(40),
  discount_type: z.enum(['percent', 'fixed_minor']),
  discount_value: z.number().int().positive(),
  max_redemptions: z.number().int().positive().nullable().optional(),
  expires_at: z.string().datetime().nullable().optional(),
});

const updatePresetSchema = z.object({
  label: z.string().min(1).max(80).optional(),
  practitioner_label: z.string().min(1).max(60).optional(),
  card_label: z.string().min(1).max(60).optional(),
  item_label: z.string().min(1).max(80).optional(),
  issue_label: z.string().min(1).max(80).optional(),
  search_hint: z.string().min(1).max(120).optional(),
  card_prefix: z.string().min(1).max(6).optional(),
  card_statuses: z
    .array(z.object({ key: z.string(), label: z.string() }))
    .length(5)
    .optional(),
  services: z.array(z.string()).optional(),
});

const flagSchema = z.object({
  key: z.string().min(2).max(60),
  scope: z.enum(['global', 'plan', 'tenant']),
  scope_id: z.string().uuid().nullable().optional(),
  enabled: z.boolean(),
});

const announcementSchema = z.object({
  title: z.string().min(2).max(140),
  body: z.string().min(2).max(1000),
  audience: z.enum(['all', 'plan', 'tenant']).default('all'),
  audience_target_id: z.string().uuid().nullable().optional(),
  starts_at: z.string().datetime(),
  ends_at: z.string().datetime(),
});

const createPlatformUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(120),
  role: z.enum(['super_admin', 'support', 'finance']),
  password: z.string().min(8),
});

const updatePlatformUserSchema = z.object({
  role: z.enum(['super_admin', 'support', 'finance']).optional(),
  status: z.enum(['active', 'disabled']).optional(),
});

@Controller(['admin/v1', 'api/admin/v1'])
@UseGuards(RateLimitGuard, MasterAuthGuard, MasterPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class AdminOpsController {
  constructor(@Inject(AdminOpsService) private readonly ops: AdminOpsService) {}

  @Get('plans')
  @RequirePlatformPermission('plans.view')
  listPlans() {
    return this.ops.listPlans();
  }

  @Post('plans')
  @RequirePlatformPermission('plans.manage')
  createPlan(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(createPlanSchema)) body: z.infer<typeof createPlanSchema>,
  ) {
    return this.ops.createPlan({
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Patch('plans/:id')
  @RequirePlatformPermission('plans.manage')
  updatePlan(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updatePlanSchema)) body: z.infer<typeof updatePlanSchema>,
  ) {
    return this.ops.updatePlan({
      planId: id,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Get('subscriptions')
  @RequirePlatformPermission('billing.view')
  listSubscriptions() {
    return this.ops.listSubscriptions();
  }

  @Patch('subscriptions/:id')
  @RequirePlatformPermission('billing.manage')
  updateSubscription(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateSubSchema)) body: z.infer<typeof updateSubSchema>,
  ) {
    return this.ops.updateSubscription({
      subscriptionId: id,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Get('invoices')
  @RequirePlatformPermission('billing.view')
  listInvoices() {
    return this.ops.listInvoices();
  }

  @Post('invoices/offline')
  @RequirePlatformPermission('billing.manage')
  recordOfflineInvoice(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(offlineInvoiceSchema)) body: z.infer<typeof offlineInvoiceSchema>,
  ) {
    return this.ops.recordOfflineInvoice({
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Post('invoices/:id/refund')
  @RequirePlatformPermission('billing.refund')
  refundInvoice(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(refundSchema)) body: z.infer<typeof refundSchema>,
  ) {
    return this.ops.refundInvoice({
      invoiceId: id,
      amountMinor: body.amount_minor,
      reason: body.reason,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
    });
  }

  @Get('coupons')
  @RequirePlatformPermission('billing.view')
  listCoupons() {
    return this.ops.listCoupons();
  }

  @Post('coupons')
  @RequirePlatformPermission('billing.coupons')
  createCoupon(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(createCouponSchema)) body: z.infer<typeof createCouponSchema>,
  ) {
    return this.ops.createCoupon({
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Get('webhooks')
  @RequirePlatformPermission('billing.view')
  listWebhooks() {
    return this.ops.listWebhooks();
  }

  @Post('webhooks/:id/replay')
  @RequirePlatformPermission('billing.webhooks_replay')
  replayWebhook(@Req() req: MasterRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.ops.replayWebhook(id, req.masterAuth!.platformUserId, req.ip);
  }

  @Get('business-types')
  @RequirePlatformPermission('presets.view')
  listBusinessTypes() {
    return this.ops.listBusinessTypes();
  }

  @Patch('business-types/:id')
  @RequirePlatformPermission('presets.manage')
  updateBusinessType(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updatePresetSchema)) body: z.infer<typeof updatePresetSchema>,
  ) {
    return this.ops.updateBusinessType({
      id,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Get('feature-flags')
  @RequirePlatformPermission('feature_flags.view')
  listFeatureFlags() {
    return this.ops.listFeatureFlags();
  }

  @Put('feature-flags')
  @RequirePlatformPermission('feature_flags.manage')
  upsertFeatureFlag(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(flagSchema)) body: z.infer<typeof flagSchema>,
  ) {
    return this.ops.upsertFeatureFlag({
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Get('announcements')
  @RequirePlatformPermission('announcements.view')
  listAnnouncements() {
    return this.ops.listAnnouncements();
  }

  @Post('announcements')
  @RequirePlatformPermission('announcements.manage')
  createAnnouncement(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(announcementSchema)) body: z.infer<typeof announcementSchema>,
  ) {
    return this.ops.createAnnouncement({
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Get('platform-users')
  @RequirePlatformPermission('platform_users.view')
  listPlatformUsers() {
    return this.ops.listPlatformUsers();
  }

  @Post('platform-users')
  @RequirePlatformPermission('platform_users.manage')
  createPlatformUser(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(createPlatformUserSchema))
    body: z.infer<typeof createPlatformUserSchema>,
  ) {
    return this.ops.createPlatformUser({
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Patch('platform-users/:id')
  @RequirePlatformPermission('platform_users.manage')
  updatePlatformUser(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updatePlatformUserSchema))
    body: z.infer<typeof updatePlatformUserSchema>,
  ) {
    return this.ops.updatePlatformUser({
      id,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
      body,
    });
  }

  @Get('audit-log')
  @RequirePlatformPermission('audit_log.view')
  listAuditLog(
    @Query('actor') actorId?: string,
    @Query('tenant') tenantId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limitRaw?: string,
  ) {
    return this.ops.listAuditLog({
      actorId,
      tenantId,
      from,
      to,
      limit: parsePageLimit(limitRaw),
    });
  }
}
