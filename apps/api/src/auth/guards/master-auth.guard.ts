import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Db } from 'mongodb';
import {
  COLLECTIONS,
  type PlatformRole,
  type PlatformUserDoc,
} from '../../db/collections.js';
import { MONGO_DB } from '../../infra/infra.tokens.js';
import { TokenService } from '../token.service.js';

export interface MasterAuthContext {
  userId: string;
  role: PlatformRole;
  email: string;
}

export type MasterRequest = Request & {
  masterAuth?: MasterAuthContext;
};

@Injectable()
export class MasterAuthGuard implements CanActivate {
  constructor(
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(MONGO_DB) private readonly db: Db,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<MasterRequest>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Missing bearer token',
      });
    }

    const token = authHeader.slice(7).trim();
    const claims = await this.tokens.verifyMasterAccessToken(token);

    const user = await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .findOne({ _id: claims.sub, is_active: true, totp_enabled: true });

    if (!user) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Platform account is inactive, MFA not enabled, or not found',
      });
    }

    req.masterAuth = {
      userId: user._id,
      role: user.role,
      email: user.email,
    };

    return true;
  }
}
