import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TENANT_PERMISSIONS, type TenantCapability } from '@counterdesk/contracts/permissions';
import type { TenantRequest } from './tenant-auth.guard.js';

export const TENANT_PERMISSIONS_KEY = 'cd_tenant_permissions';
export const RequireTenantPermission = (...caps: TenantCapability[]) =>
  SetMetadata(TENANT_PERMISSIONS_KEY, caps);

@Injectable()
export class TenantPermissionGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<TenantCapability[] | undefined>(
      TENANT_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<TenantRequest>();
    const auth = req.tenantAuth;
    if (!auth) {
      throw new ForbiddenException({ code: 'forbidden', message: 'Missing tenant auth context' });
    }

    const rolePerms = TENANT_PERMISSIONS[auth.role];
    for (const cap of required) {
      if (!rolePerms || rolePerms[cap] === 'none') {
        throw new ForbiddenException({
          code: 'forbidden',
          message: `Role ${auth.role} lacks permission ${cap}`,
        });
      }
    }

    return true;
  }
}
