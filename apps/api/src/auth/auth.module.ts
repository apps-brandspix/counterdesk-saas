import { Global, Module } from '@nestjs/common';
import { DevConsoleOtpSender, OTP_SENDER } from './otp-sender.js';
import { OtpService } from './otp.service.js';
import { TokenService } from './token.service.js';
import { TenantAuthService } from './tenant-auth.service.js';
import { MasterAuthService } from './master-auth.service.js';
import { TenantAuthController } from './tenant-auth.controller.js';
import { MasterAuthController } from './master-auth.controller.js';
import { TenantAuthGuard } from './guards/tenant-auth.guard.js';
import { TenantPermissionGuard } from './guards/tenant-permission.guard.js';
import { MasterAuthGuard } from './guards/master-auth.guard.js';
import { MasterMfaPendingGuard } from './guards/master-mfa-pending.guard.js';
import { MasterPermissionGuard } from './guards/master-permission.guard.js';

@Global()
@Module({
  controllers: [TenantAuthController, MasterAuthController],
  providers: [
    { provide: OTP_SENDER, useClass: DevConsoleOtpSender },
    OtpService,
    TokenService,
    TenantAuthService,
    MasterAuthService,
    TenantAuthGuard,
    TenantPermissionGuard,
    MasterAuthGuard,
    MasterMfaPendingGuard,
    MasterPermissionGuard,
  ],
  exports: [
    OTP_SENDER,
    OtpService,
    TokenService,
    TenantAuthGuard,
    TenantPermissionGuard,
    MasterAuthGuard,
    MasterMfaPendingGuard,
    MasterPermissionGuard,
  ],
})
export class AuthModule {}
