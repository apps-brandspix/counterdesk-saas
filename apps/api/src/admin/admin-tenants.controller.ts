import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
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
import { AdminTenantsService } from './admin-tenants.service.js';

const suspendSchema = z.object({
  reason: z.string().max(300).optional(),
});

const extendTrialSchema = z.object({
  days: z.number().int().min(1).max(90),
});

const impersonateSchema = z.object({
  reason: z.string().min(3).max(300),
});

const noteSchema = z.object({
  body: z.string().min(1).max(2000),
});

@Controller(['admin/v1', 'api/admin/v1'])
@UseGuards(RateLimitGuard, MasterAuthGuard, MasterPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class AdminTenantsController {
  constructor(@Inject(AdminTenantsService) private readonly adminTenants: AdminTenantsService) {}

  @Get('overview')
  @RequirePlatformPermission('overview.view')
  getOverview(@Query('from') from?: string, @Query('to') to?: string) {
    return this.adminTenants.getOverview(from, to);
  }

  @Get('tenants')
  @RequirePlatformPermission('tenants.view')
  listTenants(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('plan') plan?: string,
    @Query('type') type?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.adminTenants.listTenants({
      q,
      status,
      plan,
      type,
      limit: parsePageLimit(limitRaw),
      cursor,
    });
  }

  @Get('tenants/:id')
  @RequirePlatformPermission('tenants.view')
  getTenantDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminTenants.getTenantDetail(id);
  }

  @Post('tenants/:id/suspend')
  @RequirePlatformPermission('tenants.suspend')
  suspend(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(suspendSchema)) body: z.infer<typeof suspendSchema>,
  ) {
    return this.adminTenants.suspendTenant({
      tenantId: id,
      actorId: req.masterAuth!.platformUserId,
      reason: body.reason,
      ip: req.ip,
    });
  }

  @Post('tenants/:id/reactivate')
  @RequirePlatformPermission('tenants.reactivate')
  reactivate(@Req() req: MasterRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.adminTenants.reactivateTenant({
      tenantId: id,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
    });
  }

  @Post('tenants/:id/extend-trial')
  @RequirePlatformPermission('tenants.extend_trial')
  extendTrial(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(extendTrialSchema)) body: z.infer<typeof extendTrialSchema>,
  ) {
    return this.adminTenants.extendTrial({
      tenantId: id,
      days: body.days,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
    });
  }

  @Delete('tenants/:id')
  @RequirePlatformPermission('tenants.delete')
  softDelete(@Req() req: MasterRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.adminTenants.softDeleteTenant({
      tenantId: id,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
    });
  }

  @Post('tenants/:id/impersonate')
  @RequirePlatformPermission('tenants.impersonate_readonly')
  impersonate(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(impersonateSchema)) body: z.infer<typeof impersonateSchema>,
  ) {
    return this.adminTenants.impersonateReadOnly({
      tenantId: id,
      actorId: req.masterAuth!.platformUserId,
      reason: body.reason,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('tenants/:id/notes')
  @RequirePlatformPermission('tenants.notes.write')
  addNote(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(noteSchema)) body: z.infer<typeof noteSchema>,
  ) {
    return this.adminTenants.addNote({
      tenantId: id,
      actorId: req.masterAuth!.platformUserId,
      body: body.body,
      ip: req.ip,
    });
  }

  @Post('tenants/:id/users/:userId/reset-access')
  @RequirePlatformPermission('tenants.reset_user_access')
  resetUserAccess(
    @Req() req: MasterRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.adminTenants.resetUserAccess({
      tenantId: id,
      userId,
      actorId: req.masterAuth!.platformUserId,
      ip: req.ip,
    });
  }
}
