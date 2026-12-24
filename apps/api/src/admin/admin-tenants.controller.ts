import {
  Body,
  Controller,
  Delete,
  Get,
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
import { AdminTenantsService } from './admin-tenants.service.js';

const createTenantSchema = z.object({
  business_name: z.string().min(2).max(120),
  business_type_key: z.string().min(2),
  owner_name: z.string().min(1).max(120),
  owner_email: z.string().email().optional(),
  owner_phone: z.string().min(6).optional(),
  owner_password: z.string().min(8).optional(),
  plan_key: z.string().optional(),
  country_code: z.string().min(1).default('91'),
  timezone: z.string().min(1).default('Asia/Kolkata'),
  currency: z.string().min(3).default('INR'),
});

const updateTenantSchema = z.object({
  plan_id: z.string().uuid().optional(),
  plan_key: z.string().optional(),
  business_name: z.string().min(2).max(120).optional(),
  status: z.enum(['trial', 'active', 'past_due', 'suspended', 'cancelled']).optional(),
});

const suspendSchema = z.object({
  reason: z.string().min(3).max(500),
});

const extendTrialSchema = z.object({
  days: z.number().int().min(1).max(90).default(7),
});

const impersonateSchema = z.object({
  reason: z.string().min(3).max(500),
});

const noteSchema = z.object({
  note: z.string().min(1).max(1000),
});

@Controller('admin/v1')
@UseGuards(MasterAuthGuard, MasterPermissionGuard)
export class AdminTenantsController {
  constructor(@Inject(AdminTenantsService) private readonly adminTenants: AdminTenantsService) {}

  @Get('overview')
  @RequireMasterPermission('overview.view')
  getOverview() {
    return this.adminTenants.getOverview();
  }

  @Get('tenants')
  @RequireMasterPermission('tenants.view')
  listTenants(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('plan') plan?: string,
    @Query('type') type?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.adminTenants.listTenants({ q, status, plan, type, limit, cursor });
  }

  @Post('tenants')
  @RequireMasterPermission('tenants.edit')
  createTenant(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(createTenantSchema)) body: z.infer<typeof createTenantSchema>,
  ) {
    return this.adminTenants.createTenant(req.masterAuth!, body, req.ip);
  }

  @Get('tenants/:id')
  @RequireMasterPermission('tenants.view')
  getTenantDetail(@Param('id') id: string) {
    return this.adminTenants.getTenantDetail(id);
  }

  @Patch('tenants/:id')
  @RequireMasterPermission('tenants.edit')
  updateTenant(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTenantSchema)) body: z.infer<typeof updateTenantSchema>,
  ) {
    return this.adminTenants.updateTenant(req.masterAuth!, id, body, req.ip);
  }

  @Delete('tenants/:id')
  @RequireMasterPermission('tenants.delete')
  deleteTenant(@Req() req: MasterRequest, @Param('id') id: string) {
    return this.adminTenants.softDeleteTenant(req.masterAuth!, id, req.ip);
  }

  @Post('tenants/:id/suspend')
  @RequireMasterPermission('tenants.suspend')
  suspendTenant(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(suspendSchema)) body: z.infer<typeof suspendSchema>,
  ) {
    return this.adminTenants.suspendTenant(req.masterAuth!, id, body.reason, req.ip);
  }

  @Post('tenants/:id/reactivate')
  @RequireMasterPermission('tenants.reactivate')
  reactivateTenant(@Req() req: MasterRequest, @Param('id') id: string) {
    return this.adminTenants.reactivateTenant(req.masterAuth!, id, req.ip);
  }

  @Post('tenants/:id/extend-trial')
  @RequireMasterPermission('tenants.extend_trial')
  extendTrial(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(extendTrialSchema)) body: z.infer<typeof extendTrialSchema>,
  ) {
    return this.adminTenants.extendTrial(req.masterAuth!, id, body.days, req.ip);
  }

  @Post('tenants/:id/impersonate')
  @RequireMasterPermission('tenants.impersonate_readonly')
  impersonate(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(impersonateSchema)) body: z.infer<typeof impersonateSchema>,
  ) {
    return this.adminTenants.impersonate(req.masterAuth!, id, body.reason, req.ip);
  }

  @Post('tenants/:id/notes')
  @RequireMasterPermission('tenants.notes.write')
  addNote(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(noteSchema)) body: z.infer<typeof noteSchema>,
  ) {
    return this.adminTenants.addNote(req.masterAuth!, id, body.note, req.ip);
  }

  @Post('tenants/:id/users/:userId/reset-access')
  @RequireMasterPermission('tenants.reset_user_access')
  resetUserAccess(
    @Req() req: MasterRequest,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.adminTenants.resetUserAccess(req.masterAuth!, id, userId, req.ip);
  }
}
