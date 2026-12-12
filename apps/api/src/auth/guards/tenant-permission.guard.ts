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
import {
  canTenant,
  getTenantScope,
  type TenantCapability,
} from '@counterdesk/contracts/permissions';
import type { TenantRequest } from './tenant-auth.guard.js';

export interface TenantPermissionOptions {
  allowWhenSuspended?: boolean;
  allowWhenReadOnly?: boolean;
}

export interface TenantPermissionMeta {
  capability: TenantCapability;
  options?: TenantPermissionOptions;
}

export const TENANT_PERMISSION_KEY = 'cd_tenant_permission';

export const RequireTenantPermission = (
  capability: TenantCapability,
  options?: TenantPermissionOptions,
) => SetMetadata(TENANT_PERMISSION_KEY, { capability, options } satisfies TenantPermissionMeta);

@Injectable()
export class TenantPermissionGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<TenantRequest>();
    const auth = req.tenantAuth;
    if (!auth) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Missing tenant authentication context',
      });
    }

    const meta = this.reflector.getAllAndOverride<TenantPermissionMeta | undefined>(
      TENANT_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    const isWrite = req.method !== 'GET' && req.method !== 'HEAD';

    if (isWrite && auth.isReadOnly && !meta?.options?.allowWhenReadOnly) {
      throw new ForbiddenException({
        code: 'impersonation_read_only',
        message: 'Support impersonation sessions are read-only',
      });
    }

    if (
      isWrite &&
      (auth.tenantStatus === 'suspended' || auth.tenantStatus === 'cancelled') &&
      !meta?.options?.allowWhenSuspended
    ) {
      throw new ForbiddenException({
        code: 'tenant_suspended',
        message: 'Workspace is suspended and currently read-only',
      });
    }

    if (!meta) {
      return true;
    }

    if (!canTenant(auth.role, meta.capability)) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'You do not have permission to perform this action',
      });
    }

    req.tenantAccessScope = getTenantScope(auth.role, meta.capability);
    return true;
  }
}
