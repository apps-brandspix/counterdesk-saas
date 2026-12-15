import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { TenantAuthGuard, type TenantRequest } from './guards/tenant-auth.guard.js';
import { TenantPermissionGuard } from './guards/tenant-permission.guard.js';
import { TenantAuthService } from './tenant-auth.service.js';

const otpRequestSchema = z.object({
  channel: z.enum(['sms', 'email', 'whatsapp']),
  destination: z.string().min(3),
  purpose: z.enum(['login', 'signup', 'password_reset']).default('login'),
});

const otpVerifySchema = z.object({
  channel: z.enum(['sms', 'email', 'whatsapp']),
  destination: z.string().min(3),
  code: z.string().regex(/^\d{6}$/, 'Must be a 6-digit code'),
  purpose: z.enum(['login', 'signup']).default('login'),
  name: z.string().min(1).max(120).optional(),
  tenant_id: z.string().uuid().optional(),
  portal: z.enum(['owner', 'employee']).optional(),
});

const passwordLoginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(8),
  tenant_id: z.string().uuid().optional(),
  totp_code: z.string().regex(/^\d{6}$/).optional(),
  portal: z.enum(['owner', 'employee']).optional(),
});

const passwordResetSchema = z.object({
  channel: z.enum(['sms', 'email', 'whatsapp']),
  destination: z.string().min(3),
  code: z.string().regex(/^\d{6}$/, 'Must be a 6-digit code'),
  new_password: z.string().min(8).max(128),
});

const previewInviteSchema = z.object({
  invite_code: z.string().min(6).max(128),
});

const acceptInviteSchema = z.object({
  invite_code: z.string().min(6).max(128),
  name: z.string().min(2).max(120),
  email: z.string().email().optional(),
  phone: z.string().min(8).max(20).optional(),
  password: z.string().min(8).max(128).optional(),
  otp_channel: z.enum(['sms', 'email', 'whatsapp']).optional(),
  otp_code: z.string().regex(/^\d{6}$/).optional(),
});

const createTenantSchema = z.object({
  business_name: z.string().min(2).max(120),
  business_type_key: z.string().min(2).max(40),
  owner_name: z.string().min(2).max(120),
  phone: z.string().min(8).max(20).optional(),
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  country_code: z.string().min(1).max(5).default('91'),
  timezone: z.string().min(2).max(64).default('Asia/Kolkata'),
  currency: z.string().length(3).default('INR'),
  address: z.string().max(300).optional(),
});

const refreshSchema = z.object({
  refresh_token: z.string().min(16),
});

const switchTenantSchema = z.object({
  tenant_id: z.string().uuid(),
});

@Controller('api/v1')
@UseGuards(RateLimitGuard)
export class TenantAuthController {
  constructor(@Inject(TenantAuthService) private readonly auth: TenantAuthService) {}

  @Post('auth/otp/request')
  @HttpCode(200)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  requestOtp(
    @Body(new ZodValidationPipe(otpRequestSchema)) body: z.infer<typeof otpRequestSchema>,
    @Req() req: Request,
  ) {
    return this.auth.requestOtp({
      channel: body.channel,
      destination: body.destination,
      purpose: body.purpose,
      ip: req.ip,
    });
  }

  @Post('auth/otp/verify')
  @HttpCode(200)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  verifyOtp(
    @Body(new ZodValidationPipe(otpVerifySchema)) body: z.infer<typeof otpVerifySchema>,
    @Req() req: Request,
  ) {
    return this.auth.verifyOtp({
      channel: body.channel,
      destination: body.destination,
      code: body.code,
      purpose: body.purpose,
      name: body.name,
      tenantId: body.tenant_id,
      portal: body.portal,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('auth/login')
  @HttpCode(200)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  login(
    @Body(new ZodValidationPipe(passwordLoginSchema)) body: z.infer<typeof passwordLoginSchema>,
    @Req() req: Request,
  ) {
    return this.auth.loginWithPassword({
      identifier: body.identifier,
      password: body.password,
      tenantId: body.tenant_id,
      totpCode: body.totp_code,
      portal: body.portal,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('auth/password/reset')
  @HttpCode(200)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  resetPassword(
    @Body(new ZodValidationPipe(passwordResetSchema)) body: z.infer<typeof passwordResetSchema>,
    @Req() req: Request,
  ) {
    return this.auth.resetPassword({
      channel: body.channel,
      destination: body.destination,
      code: body.code,
      newPassword: body.new_password,
      ip: req.ip,
    });
  }

  @Post('auth/invitations/preview')
  @HttpCode(200)
  @RateLimit({ max: 20, windowSec: 60, keyBy: 'ip' })
  previewInvitation(
    @Body(new ZodValidationPipe(previewInviteSchema)) body: z.infer<typeof previewInviteSchema>,
  ) {
    return this.auth.previewInvitation(body.invite_code);
  }

  @Post('auth/invitations/accept')
  @HttpCode(200)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  acceptInvitation(
    @Body(new ZodValidationPipe(acceptInviteSchema)) body: z.infer<typeof acceptInviteSchema>,
    @Req() req: Request,
  ) {
    return this.auth.acceptInvitation({
      inviteCode: body.invite_code,
      name: body.name,
      email: body.email,
      phone: body.phone,
      password: body.password,
      otpChannel: body.otp_channel,
      otpCode: body.otp_code,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('tenants')
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  createTenant(
    @Body(new ZodValidationPipe(createTenantSchema)) body: z.infer<typeof createTenantSchema>,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: Request,
  ) {
    return this.auth.createTenantWithOwner({
      businessName: body.business_name,
      businessTypeKey: body.business_type_key,
      ownerName: body.owner_name,
      phone: body.phone,
      email: body.email,
      password: body.password,
      countryCode: body.country_code,
      timezone: body.timezone,
      currency: body.currency,
      address: body.address,
      idempotencyKey,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('auth/refresh')
  @HttpCode(200)
  refresh(@Body(new ZodValidationPipe(refreshSchema)) body: z.infer<typeof refreshSchema>) {
    return this.auth.refreshSession(body.refresh_token);
  }

  @Post('auth/logout')
  @HttpCode(200)
  @UseGuards(TenantAuthGuard)
  logout(@Req() req: TenantRequest) {
    return this.auth.logout(req.tenantAuth!);
  }

  @Post('auth/switch-tenant')
  @HttpCode(200)
  @UseGuards(TenantAuthGuard)
  switchTenant(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(switchTenantSchema)) body: z.infer<typeof switchTenantSchema>,
  ) {
    return this.auth.switchTenant(
      req.tenantAuth!,
      body.tenant_id,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Get('me')
  @UseGuards(TenantAuthGuard, TenantPermissionGuard)
  @RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
  getMe(@Req() req: TenantRequest) {
    return this.auth.getMe(req.tenantAuth!);
  }
}
