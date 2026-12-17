import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PLATFORM_PERMISSIONS,
  type PlatformCapability,
} from '@counterdesk/contracts/permissions';
import type { MasterRequest } from './master-auth.guard.js';

export const MASTER_PERMISSIONS_KEY = 'cd_master_permissions';
export const RequireMasterPermission = (...caps: PlatformCapability[]) =>
  SetMetadata(MASTER_PERMISSIONS_KEY, caps);

@Injectable()
export class MasterPermissionGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PlatformCapability[] | undefined>(
      MASTER_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<MasterRequest>();
    const auth = req.masterAuth;
    if (!auth) {
      throw new ForbiddenException({ code: 'forbidden', message: 'Missing master auth context' });
    }

    const rolePerms = PLATFORM_PERMISSIONS[auth.role];
    for (const cap of required) {
      if (!rolePerms || !rolePerms[cap]) {
        throw new ForbiddenException({
          code: 'forbidden',
          message: `Platform role ${auth.role} lacks permission ${cap}`,
        });
      }
    }

    return true;
  }
}
