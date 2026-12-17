import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Db } from 'mongodb';
import {
  COLLECTIONS,
  type MembershipDoc,
  type TenantDoc,
  type TenantRole,
  type TenantStatus,
} from '../../db/collections.js';
import { TenantRepositoryFactory } from '../../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../../infra/infra.tokens.js';
import { TokenService } from '../token.service.js';

export interface TenantAuthContext {
  userId: string;
  tenantId: string;
  role: TenantRole;
  isImpersonation: boolean;
  impersonatedBy: string | null;
  tenantStatus: TenantStatus;
}

export type TenantRequest = Request & {
  tenantAuth?: TenantAuthContext;
};

@Injectable()
export class TenantAuthGuard implements CanActivate {
  constructor(
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<TenantRequest>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Missing bearer token',
      });
    }

    const token = authHeader.slice(7).trim();
    const claims = await this.tokens.verifyTenantAccessToken(token);

    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: claims.tenant_id, deleted_at: null });

    if (!tenant) {
      throw new UnauthorizedException({
        code: 'tenant_not_found',
        message: 'Workspace not found',
      });
    }

    let role: TenantRole = claims.role;
    if (!claims.impersonated_by) {
      const membershipsRepo = this.repoFactory.forCollection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS);
      const membership = await membershipsRepo.findOne(claims.tenant_id, {
        user_id: claims.sub,
        status: 'active',
      });
      if (!membership) {
        throw new UnauthorizedException({
          code: 'membership_inactive',
          message: 'Workspace membership is inactive or removed',
        });
      }
      role = membership.role;
    }

    const isWriteMethod = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
    if (claims.impersonated_by && isWriteMethod) {
      throw new ForbiddenException({
        code: 'impersonation_read_only',
        message: 'Impersonation sessions are strictly read-only',
      });
    }

    if (
      isWriteMethod &&
      (tenant.status === 'suspended' || tenant.status === 'cancelled') &&
      !req.path.startsWith('/api/v1/billing') &&
      !req.path.startsWith('/api/v1/auth')
    ) {
      throw new ForbiddenException({
        code: 'tenant_suspended',
        message: `Workspace is ${tenant.status} (read-only).`,
      });
    }

    req.tenantAuth = {
      userId: claims.sub,
      tenantId: claims.tenant_id,
      role,
      isImpersonation: Boolean(claims.impersonated_by),
      impersonatedBy: claims.impersonated_by ?? null,
      tenantStatus: tenant.status,
    };

    return true;
  }
}
