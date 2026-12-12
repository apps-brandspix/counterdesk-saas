import { Global, Module } from '@nestjs/common';
import { AuditService } from '../common/audit/audit.service.js';
import { RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { MasterAuthGuard } from './guards/master-auth.guard.js';
import { MasterPermissionGuard } from './guards/master-permission.guard.js';
import { TenantAuthGuard } from './guards/tenant-auth.guard.js';
import { TenantPermissionGuard } from './guards/tenant-permission.guard.js';
import { MasterAuthController } from './master-auth.controller.js';
import { MasterAuthService } from './master-auth.service.js';
import { LoggingOtpSender, OTP_SENDER, OtpService } from './otp.service.js';
import { SessionCacheService } from './session-cache.service.js';
import { TenantAuthController } from './tenant-auth.controller.js';
import { TenantAuthService } from './tenant-auth.service.js';
import { TokenService } from './token.service.js';

@Global()
@Module({
  controllers: [TenantAuthController, MasterAuthController],
  providers: [
    AuditService,
    TokenService,
    SessionCacheService,
    { provide: OTP_SENDER, useClass: LoggingOtpSender },
    OtpService,
    TenantAuthService,
    MasterAuthService,
    TenantAuthGuard,
    TenantPermissionGuard,
    MasterAuthGuard,
    MasterPermissionGuard,
    RateLimitGuard,
  ],
  exports: [
    AuditService,
    TokenService,
    SessionCacheService,
    TenantAuthService,
    MasterAuthService,
    TenantAuthGuard,
    TenantPermissionGuard,
    MasterAuthGuard,
    MasterPermissionGuard,
    RateLimitGuard,
  ],
})
export class AuthModule {}
