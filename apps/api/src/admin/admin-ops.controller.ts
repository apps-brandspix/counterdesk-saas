import {
  Body,
  Controller,
  Get,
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
import { MasterAuthGuard, type MasterRequest } from '../auth/guards/master-auth.guard.js';
import {
  MasterPermissionGuard,
  RequireMasterPermission,
} from '../auth/guards/master-permission.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { AdminOpsService } from './admin-ops.service.js';

const createPlanSchema = z.object({
  key: z.string().min(2).max(40),
  name: z.string().min(2).max(80),
  price_monthly_minor: z.number().int().min(0).nullable(),
  currency: z.string().optional(),
  trial_days: z.number().int().min(0).max(90).optional(),
  limits: z.object({
    max_users: z.number().int().min(1).nullable(),
    max_appointments_per_month: z.number().int().min(1).nullable(),
    max_open_cards: z.number().int().min(1).nullable(),
  }),
  features: z.record(z.boolean()).optional(),
});

const updatePlanSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  price_monthly_minor: z.number().int().min(0).nullable().optional(),
  trial_days: z.number().int().min(0).max(90).optional(),
  is_active: z.boolean().optional(),
  limits: z
    .object({
      max_users: z.number().int().min(1).nullable().optional(),
      max_appointments_per_month: z.number().int().min(1).nullable().optional(),
      max_open_cards: z.number().int().min(1).nullable().optional(),
    })
    .optional(),
  features: z.record(z.boolean()).optional(),
});

const refundSchema = z.object({
  amount_minor: z.number().int().positive(),
  reason: z.string().min(3).max(500),
});

const couponSchema = z.object({
  code: z.string().min(2).max(40),
  percent_off: z.number().int().min(1).max(100).optional(),
  amount_off_minor: z.number().int().min(1).optional(),
});

const flagSchema = z.object({
  key: z.string().min(2).max(80),
  enabled: z.boolean(),
  description: z.string().max(300).optional(),
});

const appearanceSchema = z.object({
  theme_key: z.enum([
    'royal_navy',
    'forest_emerald',
    'sunset_coral',
    'amethyst_plum',
    'slate_graphite',
  ]),
});

const securitySchema = z.object({
  master_otp_required: z.boolean(),
});

const announcementSchema = z.object({
  title: z.string().min(2).max(120),
  body: z.string().min(2).max(1000),
  is_active: z.boolean().optional(),
});

const createPlatformUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(120),
  role: z.enum(['super_admin', 'support', 'finance']),
  password: z.string().min(12),
});

const updatePlatformUserSchema = z.object({
  role: z.enum(['super_admin', 'support', 'finance']).optional(),
  is_active: z.boolean().optional(),
  reset_mfa: z.boolean().optional(),
  mfa_required: z.boolean().optional(),
});

@Controller('admin/v1')
@UseGuards(MasterAuthGuard, MasterPermissionGuard)
export class AdminOpsController {
  constructor(@Inject(AdminOpsService) private readonly ops: AdminOpsService) {}

  @Get('plans')
  @RequireMasterPermission('plans.view')
  listPlans() {
    return this.ops.listPlans();
  }

  @Post('plans')
  @RequireMasterPermission('plans.manage')
  createPlan(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(createPlanSchema)) body: z.infer<typeof createPlanSchema>,
  ) {
    return this.ops.createPlan(req.masterAuth!, body, req.ip);
  }

  @Patch('plans/:id')
  @RequireMasterPermission('plans.manage')
  updatePlan(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePlanSchema)) body: z.infer<typeof updatePlanSchema>,
  ) {
    return this.ops.updatePlan(req.masterAuth!, id, body, req.ip);
  }

  @Get('subscriptions')
  @RequireMasterPermission('billing.view')
  listSubscriptions() {
    return this.ops.listSubscriptions();
  }

  @Get('invoices')
  @RequireMasterPermission('billing.view')
  listInvoices() {
    return this.ops.listInvoices();
  }

  @Post('invoices/:id/refund')
  @HttpCode(200)
  @RequireMasterPermission('billing.refund')
  refundInvoice(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(refundSchema)) body: z.infer<typeof refundSchema>,
  ) {
    return this.ops.refundInvoice(req.masterAuth!, id, body, req.ip);
  }

  @Get('coupons')
  @RequireMasterPermission('billing.coupons')
  listCoupons() {
    return this.ops.listCoupons();
  }

  @Post('coupons')
  @RequireMasterPermission('billing.coupons')
  createCoupon(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(couponSchema)) body: z.infer<typeof couponSchema>,
  ) {
    return this.ops.createCoupon(req.masterAuth!, body, req.ip);
  }

  @Get('webhooks')
  @RequireMasterPermission('billing.view')
  listWebhooks() {
    return this.ops.listWebhooks();
  }

  @Get('appearance')
  @RequireMasterPermission('presets.view')
  getAppearance() {
    return this.ops.getAppearance();
  }

  @Patch('appearance')
  @RequireMasterPermission('presets.manage')
  updateAppearance(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(appearanceSchema)) body: z.infer<typeof appearanceSchema>,
  ) {
    return this.ops.updateAppearance(req.masterAuth!, body.theme_key, req.ip);
  }

  @Get('security')
  @RequireMasterPermission('platform_users.view')
  getSecuritySettings() {
    return this.ops.getSecuritySettings();
  }

  @Patch('security')
  @RequireMasterPermission('platform_users.manage')
  updateSecuritySettings(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(securitySchema)) body: z.infer<typeof securitySchema>,
  ) {
    return this.ops.updateSecuritySettings(req.masterAuth!, body.master_otp_required, req.ip);
  }

  @Get('business-types')
  @RequireMasterPermission('presets.view')
  listBusinessTypes() {
    return this.ops.listBusinessTypes();
  }

  @Patch('business-types/:id')
  @RequireMasterPermission('presets.manage')
  updateBusinessType(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.ops.updateBusinessType(req.masterAuth!, id, body, req.ip);
  }

  @Get('feature-flags')
  @RequireMasterPermission('feature_flags.view')
  listFeatureFlags() {
    return this.ops.listFeatureFlags();
  }

  @Post('feature-flags')
  @RequireMasterPermission('feature_flags.manage')
  upsertFeatureFlag(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(flagSchema)) body: z.infer<typeof flagSchema>,
  ) {
    return this.ops.upsertFeatureFlag(req.masterAuth!, body, req.ip);
  }

  @Get('announcements')
  @RequireMasterPermission('announcements.view')
  listAnnouncements() {
    return this.ops.listAnnouncements();
  }

  @Post('announcements')
  @RequireMasterPermission('announcements.manage')
  createAnnouncement(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(announcementSchema)) body: z.infer<typeof announcementSchema>,
  ) {
    return this.ops.createAnnouncement(req.masterAuth!, body, req.ip);
  }

  @Get('platform-users')
  @RequireMasterPermission('platform_users.view')
  listPlatformUsers() {
    return this.ops.listPlatformUsers();
  }

  @Post('platform-users')
  @RequireMasterPermission('platform_users.manage')
  createPlatformUser(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(createPlatformUserSchema))
    body: z.infer<typeof createPlatformUserSchema>,
  ) {
    return this.ops.createPlatformUser(req.masterAuth!, body, req.ip);
  }

  @Patch('platform-users/:id')
  @RequireMasterPermission('platform_users.manage')
  updatePlatformUser(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePlatformUserSchema))
    body: z.infer<typeof updatePlatformUserSchema>,
  ) {
    return this.ops.updatePlatformUser(req.masterAuth!, id, body, req.ip);
  }

  @Get('audit-log')
  @RequireMasterPermission('audit_log.view')
  listAuditLog(
    @Query('tenant_id') tenant_id?: string,
    @Query('actor_id') actor_id?: string,
    @Query('action') action?: string,
  ) {
    return this.ops.listAuditLog({ tenant_id, actor_id, action });
  }
}
