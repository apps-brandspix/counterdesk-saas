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
import { canPlatform, type PlatformCapability } from '@counterdesk/contracts/permissions';
import type { MasterRequest } from './master-auth.guard.js';

export const PLATFORM_PERMISSION_KEY = 'cd_platform_permission';
export const RequirePlatformPermission = (capability: PlatformCapability) =>
  SetMetadata(PLATFORM_PERMISSION_KEY, capability);

@Injectable()
export class MasterPermissionGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<MasterRequest>();
    const auth = req.masterAuth;
    if (!auth) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Missing platform authentication context',
      });
    }

    const capability = this.reflector.getAllAndOverride<PlatformCapability | undefined>(
      PLATFORM_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!capability) {
      return true;
    }

    if (!canPlatform(auth.role, capability)) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Platform role lacks permission for this action',
      });
    }

    return true;
  }
}
