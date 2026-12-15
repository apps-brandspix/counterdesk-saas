import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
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
import { generateOpaqueToken, normalizePhoneE164, sha256Hex } from '../common/crypto/crypto.utils.js';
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
                m.role, m.status, m.invite_expires_at, m.notification_prefs, m.created_at, m.deactivated_at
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

    const inviteCode = `CD-${generateOpaqueToken(15)}`;
    const inviteTokenHash = sha256Hex(inviteCode);
    const inviteExpiresAt = new Date(Date.now() + 7 * 86400 * 1000);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.planLimits.assertWithinLimit(client, params.tenantId, 'users');

      let existingUser:
        | { id: string; name: string; email: string | null; phone_e164: string | null }
        | undefined;
      if (phoneE164) {
        const existingPhone = await client.query<{
          id: string;
          name: string;
          email: string | null;
          phone_e164: string | null;
        }>('SELECT id, name, email, phone_e164 FROM users WHERE phone_e164 = $1 AND deleted_at IS NULL', [
          phoneE164,
        ]);
        existingUser = existingPhone.rows[0];
      }
      if (!existingUser && emailNorm) {
        const existingEmail = await client.query<{
          id: string;
          name: string;
          email: string | null;
          phone_e164: string | null;
        }>('SELECT id, name, email, phone_e164 FROM users WHERE lower(email) = $1 AND deleted_at IS NULL', [
          emailNorm,
        ]);
        existingUser = existingEmail.rows[0];
      }

      let userId = existingUser?.id;
      let userName = existingUser?.name ?? params.body.name.trim();
      if (!userId) {
        userId = uuidv7();
        userName = params.body.name.trim();
        await client.query(
          `INSERT INTO users (id, email, phone_e164, name, password_hash, status)
           VALUES ($1, $2, $3, $4, $5, 'active')`,
          [userId, emailNorm, phoneE164, userName, passwordHash],
        );
      }

      const existingMem = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM memberships
          WHERE tenant_id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [params.tenantId, userId],
      );
      if (existingMem.rows[0] && existingMem.rows[0].status === 'active') {
        throw new ConflictException({
          code: 'member_exists',
          message: 'User is already an active member of this workspace',
        });
      }

      const membershipId = existingMem.rows[0]?.id ?? uuidv7();
      if (existingMem.rows[0]) {
        await client.query(
          `UPDATE memberships
              SET role = $1,
                  status = 'invited',
                  deactivated_at = NULL,
                  invited_by_user_id = $2,
                  invite_token_hash = $3,
                  invite_expires_at = $4,
                  permission_version = permission_version + 1,
                  version = version + 1
            WHERE id = $5`,
          [
            params.body.role,
            params.actorUserId,
            inviteTokenHash,
            inviteExpiresAt.toISOString(),
            membershipId,
          ],
        );
      } else {
        await client.query(
          `INSERT INTO memberships (
            id, tenant_id, user_id, role, status, invited_by_user_id, invite_token_hash, invite_expires_at
          ) VALUES ($1, $2, $3, $4, 'invited', $5, $6, $7)`,
          [
            membershipId,
            params.tenantId,
            userId,
            params.body.role,
            params.actorUserId,
            inviteTokenHash,
            inviteExpiresAt.toISOString(),
          ],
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
          afterState: { user_id: userId, role: params.body.role, status: 'invited' },
          ip: params.ip,
        },
        client,
      );

      await client.query('COMMIT');
      return {
        membership_id: membershipId,
        user_id: userId,
        name: userName,
        email: existingUser?.email ?? emailNorm,
        phone_e164: existingUser?.phone_e164 ?? phoneE164,
        role: params.body.role,
        status: 'invited',
        invite_code: inviteCode,
        invite_expires_at: inviteExpiresAt.toISOString(),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async revokeInvite(params: {
    tenantId: string;
    membershipId: string;
    actorUserId: string;
    ip?: string | null;
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const res = await client.query<{ id: string; user_id: string; role: TenantRole }>(
        `UPDATE memberships
            SET deleted_at = now(),
                invite_token_hash = NULL,
                invite_expires_at = NULL,
                permission_version = permission_version + 1,
                version = version + 1
          WHERE id = $1 AND status = 'invited' AND deleted_at IS NULL
          RETURNING id, user_id, role`,
        [params.membershipId],
      );

      const revoked = res.rows[0];
      if (!revoked) {
        throw new NotFoundException({
          code: 'not_found',
          message: 'Pending invitation not found or already accepted',
        });
      }

      await this.audit.record(
        {
          actorType: 'tenant_user',
          actorId: params.actorUserId,
          tenantId: params.tenantId,
          action: 'membership.invite_revoked',
          targetType: 'membership',
          targetId: revoked.id,
          afterState: { user_id: revoked.user_id, role: revoked.role },
          ip: params.ip,
        },
        client,
      );

      return { revoked: true, membership_id: revoked.id };
    });
  }

  async changeRole(params: {
    tenantId: string;
    targetUserId: string;
    newRole: TenantRole;
    actorUserId: string;
    ip?: string | null;
  }) {
    const ownerCheck = await this.pool.query<{ owner_user_id: string }>(
      'SELECT owner_user_id FROM tenants WHERE id = $1',
      [params.tenantId],
    );
    if (ownerCheck.rows[0]?.owner_user_id === params.targetUserId && params.newRole !== 'owner') {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Primary shop owner role cannot be reassigned',
      });
    }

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
    const targetRes = await this.pool.query<{ role: TenantRole }>(
      `SELECT role FROM memberships WHERE tenant_id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [params.tenantId, params.targetUserId],
    );
    if (targetRes.rows[0]?.role === 'owner') {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Shop Owner membership cannot be deactivated',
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

  @Delete('invites/:membershipId')
  @RequireTenantPermission('team.invite')
  revokeInvite(
    @Req() req: TenantRequest,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
  ) {
    return this.team.revokeInvite({
      tenantId: req.tenantAuth!.tenantId,
      membershipId,
      actorUserId: req.tenantAuth!.userId,
      ip: req.ip,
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
