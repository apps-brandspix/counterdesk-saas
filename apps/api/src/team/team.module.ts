import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import argon2 from 'argon2';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { TenantRole } from '@counterdesk/contracts/permissions';
import { AuditService } from '../common/audit/audit.service.js';
import { normalizePhoneE164 } from '../common/crypto/crypto.utils.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { TenantAuthService } from '../auth/tenant-auth.service.js';
import { TenantDbService } from '../db/tenant-db.service.js';
import { PG_POOL } from '../infra/infra.tokens.js';

const inviteSchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().min(8).max(20).optional(),
  email: z.string().email().optional(),
  role: z.enum(['manager', 'staff', 'practitioner']),
  password: z.string().min(8).optional(),
});

const updateRoleSchema = z.object({
  role: z.enum(['owner', 'manager', 'staff', 'practitioner']),
});

const notificationPrefsSchema = z.object({
  digest_enabled: z.boolean().optional(),
  digest_hour: z.number().int().min(0).max(23).optional(),
  notify_assigned: z.boolean().optional(),
});

@Injectable()
export class TeamService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(TenantDbService) private readonly db: TenantDbService,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
    @Inject(TenantAuthService) private readonly tenantAuth: TenantAuthService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const { rows } = await client.query(
        `SELECT m.id AS membership_id, m.user_id, u.name, u.email, u.phone_e164,
                m.role, m.status, m.notification_prefs, m.created_at, m.deactivated_at
           FROM memberships m
           JOIN users u ON u.id = m.user_id
          WHERE m.deleted_at IS NULL AND u.deleted_at IS NULL
          ORDER BY m.created_at ASC`,
      );
      return { items: rows };
    });
  }

  async invite(params: {
    tenantId: string;
    actorUserId: string;
    ip?: string | null;
    body: z.infer<typeof inviteSchema>;
  }) {
    if (!params.body.phone && !params.body.email) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Phone or email is required',
        fields: { phone: 'required' },
      });
    }

    const tenantRes = await this.pool.query<{ country_code: string }>(
      'SELECT country_code FROM tenants WHERE id = $1',
      [params.tenantId],
    );
    const countryCode = tenantRes.rows[0]?.country_code ?? '91';
    const phoneE164 = params.body.phone
      ? normalizePhoneE164(params.body.phone, countryCode)
      : null;
    const emailNorm = params.body.email ? params.body.email.trim().toLowerCase() : null;
    const passwordHash = params.body.password
      ? await argon2.hash(params.body.password, { type: argon2.argon2id })
      : null;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.planLimits.assertWithinLimit(client, params.tenantId, 'users');

      let userId: string | undefined;
      if (phoneE164) {
        const existingPhone = await client.query<{ id: string }>(
          'SELECT id FROM users WHERE phone_e164 = $1 AND deleted_at IS NULL',
          [phoneE164],
        );
        userId = existingPhone.rows[0]?.id;
      }
      if (!userId && emailNorm) {
        const existingEmail = await client.query<{ id: string }>(
          'SELECT id FROM users WHERE lower(email) = $1 AND deleted_at IS NULL',
          [emailNorm],
        );
        userId = existingEmail.rows[0]?.id;
      }

      if (!userId) {
        userId = uuidv7();
        await client.query(
          `INSERT INTO users (id, email, phone_e164, name, password_hash, status)
           VALUES ($1, $2, $3, $4, $5, 'active')`,
          [userId, emailNorm, phoneE164, params.body.name.trim(), passwordHash],
        );
      }

      const existingMem = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM memberships
          WHERE tenant_id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [params.tenantId, userId],
      );
      if (existingMem.rows[0] && existingMem.rows[0].status !== 'deactivated') {
        throw new ConflictException({
          code: 'member_exists',
          message: 'User is already a member of this workspace',
        });
      }

      const membershipId = existingMem.rows[0]?.id ?? uuidv7();
      if (existingMem.rows[0]) {
        await client.query(
          `UPDATE memberships
              SET role = $1, status = 'active', deactivated_at = NULL, permission_version = permission_version + 1
            WHERE id = $2`,
          [params.body.role, membershipId],
        );
      } else {
        await client.query(
          `INSERT INTO memberships (id, tenant_id, user_id, role, status, invited_by_user_id)
           VALUES ($1, $2, $3, $4, 'active', $5)`,
          [membershipId, params.tenantId, userId, params.body.role, params.actorUserId],
        );
      }

      await this.audit.record(
        {
          actorType: 'tenant_user',
          actorId: params.actorUserId,
          tenantId: params.tenantId,
          action: 'membership.invited',
          targetType: 'membership',
          targetId: membershipId,
          afterState: { user_id: userId, role: params.body.role },
          ip: params.ip,
        },
        client,
      );

      await client.query('COMMIT');
      return {
        membership_id: membershipId,
        user_id: userId,
        name: params.body.name.trim(),
        email: emailNorm,
        phone_e164: phoneE164,
        role: params.body.role,
        status: 'active',
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async changeRole(params: {
    tenantId: string;
    targetUserId: string;
    newRole: TenantRole;
    actorUserId: string;
    ip?: string | null;
  }) {
    const updated = await this.tenantAuth.updateMembershipRole(params);
    if (!updated) {
      throw new NotFoundException({ code: 'not_found', message: 'Team member not found' });
    }
    return updated;
  }

  async deactivate(params: {
    tenantId: string;
    targetUserId: string;
    actorUserId: string;
    ip?: string | null;
  }) {
    if (params.targetUserId === params.actorUserId) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'You cannot deactivate your own membership',
      });
    }
    const ok = await this.tenantAuth.deactivateMembership(params);
    if (!ok) {
      throw new NotFoundException({ code: 'not_found', message: 'Team member not found' });
    }
    return { deactivated: true };
  }

  async updateNotificationPrefs(
    tenantId: string,
    userId: string,
    prefs: z.infer<typeof notificationPrefsSchema>,
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const { rows } = await client.query<{ notification_prefs: Record<string, unknown> }>(
        `UPDATE memberships
            SET notification_prefs = notification_prefs || $1::jsonb,
                version = version + 1
          WHERE user_id = $2 AND deleted_at IS NULL
          RETURNING notification_prefs`,
        [JSON.stringify(prefs), userId],
      );
      if (!rows[0]) {
        throw new NotFoundException({ code: 'not_found', message: 'Membership not found' });
      }
      return rows[0];
    });
  }
}

@Controller('api/v1/team')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class TeamController {
  constructor(@Inject(TeamService) private readonly team: TeamService) {}

  @Get()
  @RequireTenantPermission('team.view')
  list(@Req() req: TenantRequest) {
    return this.team.list(req.tenantAuth!.tenantId);
  }

  @Post('invites')
  @RequireTenantPermission('team.invite')
  invite(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(inviteSchema)) body: z.infer<typeof inviteSchema>,
  ) {
    return this.team.invite({
      tenantId: req.tenantAuth!.tenantId,
      actorUserId: req.tenantAuth!.userId,
      ip: req.ip,
      body,
    });
  }

  @Patch('me/notifications')
  @RequireTenantPermission('today.view')
  updateMyNotifications(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(notificationPrefsSchema))
    body: z.infer<typeof notificationPrefsSchema>,
  ) {
    return this.team.updateNotificationPrefs(req.tenantAuth!.tenantId, req.tenantAuth!.userId, body);
  }

  @Patch(':userId')
  @RequireTenantPermission('team.manage_roles')
  changeRole(
    @Req() req: TenantRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(updateRoleSchema)) body: z.infer<typeof updateRoleSchema>,
  ) {
    return this.team.changeRole({
      tenantId: req.tenantAuth!.tenantId,
      targetUserId: userId,
      newRole: body.role,
      actorUserId: req.tenantAuth!.userId,
      ip: req.ip,
    });
  }

  @Delete(':userId')
  @RequireTenantPermission('team.deactivate')
  deactivate(@Req() req: TenantRequest, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.team.deactivate({
      tenantId: req.tenantAuth!.tenantId,
      targetUserId: userId,
      actorUserId: req.tenantAuth!.userId,
      ip: req.ip,
    });
  }
}

@Module({
  controllers: [TeamController],
  providers: [TeamService],
  exports: [TeamService],
})
export class TeamModule {}
