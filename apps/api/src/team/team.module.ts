import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Db } from 'mongodb';
import { z } from 'zod';
import { TenantAuthGuard, type TenantAuthContext, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { generateOpaqueToken, normalizePhoneE164 } from '../common/crypto/crypto.utils.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import {
  COLLECTIONS,
  type InvitationDoc,
  type MembershipDoc,
  type TenantRole,
  type UserDoc,
} from '../db/collections.js';
import { TenantRepositoryFactory } from '../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../infra/infra.tokens.js';

const inviteSchema = z.object({
  email: z.string().email().optional(),
  phone: z.string().min(6).optional(),
  role: z.enum(['owner', 'manager', 'staff', 'practitioner']),
});

const updateMemberSchema = z.object({
  role: z.enum(['owner', 'manager', 'staff', 'practitioner']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

const notifPrefsSchema = z.object({
  digest_enabled: z.boolean().optional(),
  digest_hour: z.number().int().min(0).max(23).optional(),
  assigned_only: z.boolean().optional(),
});

@Injectable()
export class TeamService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
  ) {}

  private membershipsRepo() {
    return this.repoFactory.forCollection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS);
  }

  private invitationsRepo() {
    return this.repoFactory.forCollection<InvitationDoc>(COLLECTIONS.INVITATIONS);
  }

  async list(tenantId: string) {
    const [memberships, invitations] = await Promise.all([
      this.membershipsRepo().findMany(tenantId, {}, { sort: { created_at: 1 } }),
      this.invitationsRepo().findMany(tenantId, { status: 'pending' }, { sort: { created_at: -1 } }),
    ]);

    const userIds = memberships.map((m) => m.user_id);
    const users = userIds.length
      ? await this.db
          .collection<UserDoc>(COLLECTIONS.USERS)
          .find({ _id: { $in: userIds } })
          .toArray()
      : [];
    const userMap = new Map(users.map((u) => [u._id, u]));

    return {
      members: memberships.map((m) => {
        const u = userMap.get(m.user_id);
        return {
          id: m._id,
          user_id: m.user_id,
          name: u?.name ?? 'Team Member',
          email: u?.email ?? null,
          phone: u?.phone ?? null,
          role: m.role,
          status: m.status,
          notification_prefs: m.notification_prefs,
        };
      }),
      invitations: invitations.map((inv) => ({
        id: inv._id,
        invite_code: inv.invite_code,
        email: inv.email,
        phone: inv.phone,
        role: inv.role,
        status: inv.status,
        expires_at: inv.expires_at.toISOString(),
      })),
    };
  }

  async invite(
    auth: TenantAuthContext,
    body: { email?: string; phone?: string; role: TenantRole },
  ) {
    if (!body.email && !body.phone) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Email or phone is required for an invitation',
      });
    }

    await this.planLimits.assertCanAddUser(auth.tenantId);

    const now = new Date();
    const doc = await this.invitationsRepo().insertOne(auth.tenantId, {
      _id: uuidv7(),
      invite_code: `CD-${generateOpaqueToken(6)}`,
      email: body.email?.trim().toLowerCase() ?? null,
      phone: body.phone ? normalizePhoneE164(body.phone) : null,
      role: body.role,
      status: 'pending',
      invited_by: auth.userId,
      expires_at: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    return {
      id: doc._id,
      invite_code: doc.invite_code,
      email: doc.email,
      phone: doc.phone,
      role: doc.role,
      status: doc.status,
      expires_at: doc.expires_at.toISOString(),
    };
  }

  async updateMember(
    auth: TenantAuthContext,
    memberId: string,
    body: { role?: TenantRole; status?: 'active' | 'inactive' },
  ) {
    const member = await this.membershipsRepo().findById(auth.tenantId, memberId);
    if (!member) {
      throw new NotFoundException({ code: 'not_found', message: 'Team member not found' });
    }
    const updated = await this.membershipsRepo().updateWithVersion(
      auth.tenantId,
      memberId,
      member.version,
      body,
    );
    return {
      id: updated?._id ?? member._id,
      role: updated?.role ?? member.role,
      status: updated?.status ?? member.status,
    };
  }

  async updateNotificationPrefs(
    auth: TenantAuthContext,
    body: { digest_enabled?: boolean; digest_hour?: number; assigned_only?: boolean },
  ) {
    const member = await this.membershipsRepo().findOne(auth.tenantId, { user_id: auth.userId });
    if (!member) {
      throw new NotFoundException({ code: 'not_found', message: 'Membership not found' });
    }
    const nextPrefs = {
      ...member.notification_prefs,
      ...body,
    };
    await this.membershipsRepo().updateWithVersion(auth.tenantId, member._id, member.version, {
      notification_prefs: nextPrefs,
    });
    return { notification_prefs: nextPrefs };
  }
}

@Controller('api/v1/team')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class TeamController {
  constructor(@Inject(TeamService) private readonly team: TeamService) {}

  @Get()
  @RequireTenantPermission('team.view')
  list(@Req() req: TenantRequest) {
    return this.team.list(req.tenantAuth!.tenantId);
  }

  @Post('invite')
  @RequireTenantPermission('team.invite')
  invite(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(inviteSchema)) body: z.infer<typeof inviteSchema>,
  ) {
    return this.team.invite(req.tenantAuth!, body);
  }

  @Patch('notifications')
  updateNotifications(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(notifPrefsSchema)) body: z.infer<typeof notifPrefsSchema>,
  ) {
    return this.team.updateNotificationPrefs(req.tenantAuth!, body);
  }

  @Patch(':memberId')
  @RequireTenantPermission('team.manage_roles')
  updateMember(
    @Req() req: TenantRequest,
    @Param('memberId') memberId: string,
    @Body(new ZodValidationPipe(updateMemberSchema)) body: z.infer<typeof updateMemberSchema>,
  ) {
    return this.team.updateMember(req.tenantAuth!, memberId, body);
  }
}

@Module({
  controllers: [TeamController],
  providers: [TeamService],
})
export class TeamModule {}
