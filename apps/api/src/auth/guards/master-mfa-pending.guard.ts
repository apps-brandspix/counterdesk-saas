import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Db } from 'mongodb';
import { COLLECTIONS, type PlatformUserDoc } from '../../db/collections.js';
import { MONGO_DB } from '../../infra/infra.tokens.js';
import { TokenService } from '../token.service.js';
import type { MasterRequest } from './master-auth.guard.js';

@Injectable()
export class MasterMfaPendingGuard implements CanActivate {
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
    const claims = await this.tokens.verifyMasterMfaPendingToken(token);

    const user = await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .findOne({ _id: claims.sub, is_active: true });

    if (!user) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Platform account is inactive or not found',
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
