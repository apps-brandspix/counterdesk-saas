import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { PlatformRole } from '@counterdesk/contracts/permissions';
import { SessionCacheService } from '../session-cache.service.js';
import { TokenService } from '../token.service.js';

export interface MasterAuthContext {
  platformUserId: string;
  sessionId: string;
  role: PlatformRole;
  mfaVerified: boolean;
}

export type MasterRequest = Request & { masterAuth?: MasterAuthContext };

export const ALLOW_PENDING_MFA_KEY = 'cd_allow_pending_mfa';
export const AllowPendingMfa = () => SetMetadata(ALLOW_PENDING_MFA_KEY, true);

@Injectable()
export class MasterAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(SessionCacheService) private readonly sessions: SessionCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<MasterRequest>();
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Missing platform bearer token',
      });
    }

    const rawToken = authHeader.slice(7).trim();
    const payload = await this.tokens.verifyMasterAccessToken(rawToken);

    const valid = await this.sessions.isPlatformSessionValid(payload.sid);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'session_revoked',
        message: 'Platform session has been revoked or expired',
      });
    }

    const allowPendingMfa = this.reflector.getAllAndOverride<boolean | undefined>(
      ALLOW_PENDING_MFA_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!payload.mfa && !allowPendingMfa) {
      throw new ForbiddenException({
        code: 'mfa_required',
        message: 'TOTP multi-factor authentication verification is required',
      });
    }

    req.masterAuth = {
      platformUserId: payload.sub,
      sessionId: payload.sid,
      role: payload.role,
      mfaVerified: payload.mfa,
    };

    return true;
  }
}
