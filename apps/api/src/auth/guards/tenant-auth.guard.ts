import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AccessScope, TenantRole } from '@counterdesk/contracts/permissions';
import { SessionCacheService } from '../session-cache.service.js';
import { TokenService } from '../token.service.js';

export interface TenantAuthContext {
  userId: string;
  tenantId: string;
  membershipId: string;
  sessionId: string;
  role: TenantRole;
  permissionVersion: number;
  tenantStatus: 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled';
  isReadOnly: boolean;
  impersonatedBy?: string;
}

export type TenantRequest = Request & {
  tenantAuth?: TenantAuthContext;
  tenantAccessScope?: AccessScope;
};

@Injectable()
export class TenantAuthGuard implements CanActivate {
  constructor(
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(SessionCacheService) private readonly sessions: SessionCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<TenantRequest>();
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Missing bearer access token',
      });
    }

    const rawToken = authHeader.slice(7).trim();
    const payload = await this.tokens.verifyTenantAccessToken(rawToken);

    const session = await this.sessions.isTenantSessionValid(payload.sid);
    if (session.revoked) {
      throw new UnauthorizedException({
        code: 'session_revoked',
        message: 'Session has been revoked or expired',
      });
    }

    const live = await this.sessions.getLiveMembershipState(payload.mid);
    if (
      !live ||
      live.tenantId !== payload.tid ||
      live.userId !== payload.sub ||
      live.membershipStatus !== 'active' ||
      live.userStatus !== 'active'
    ) {
      throw new UnauthorizedException({
        code: 'membership_inactive',
        message: 'Workspace membership is inactive or deactivated',
      });
    }

    req.tenantAuth = {
      userId: live.userId,
      tenantId: live.tenantId,
      membershipId: live.membershipId,
      sessionId: payload.sid,
      role: live.role,
      permissionVersion: live.permissionVersion,
      tenantStatus: live.tenantStatus,
      isReadOnly: session.isReadOnly || payload.ro === true,
      impersonatedBy: payload.impBy,
    };

    return true;
  }
}
