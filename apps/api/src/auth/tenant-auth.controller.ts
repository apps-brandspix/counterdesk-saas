import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { TenantAuthGuard, type TenantRequest } from './guards/tenant-auth.guard.js';
import { TenantAuthService } from './tenant-auth.service.js';

const otpRequestSchema = z.object({
  channel: z.enum(['sms', 'email', 'whatsapp']),
  destination: z.string().min(3),
  purpose: z.enum(['login', 'signup', 'password_reset']).optional(),
});

const otpVerifySchema = z.object({
  channel: z.enum(['sms', 'email', 'whatsapp']),
  destination: z.string().min(3),
  code: z.string().min(4).max(10),
  purpose: z.enum(['login', 'signup']).optional(),
  name: z.string().min(1).max(120).optional(),
  tenant_id: z.string().uuid().optional(),
  portal: z.enum(['owner', 'employee']).optional(),
});

const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(6),
  tenant_id: z.string().uuid().optional(),
  totp_code: z.string().optional(),
  portal: z.enum(['owner', 'employee']).optional(),
});

const resetPasswordSchema = z.object({
  channel: z.enum(['sms', 'email', 'whatsapp']),
  destination: z.string().min(3),
  code: z.string().min(4).max(10),
  new_password: z.string().min(8),
});

const createTenantSchema = z.object({
  business_name: z.string().min(2).max(120),
  business_type_key: z.string().min(2),
  owner_name: z.string().min(1).max(120),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  country_code: z.string().min(1).default('91'),
  timezone: z.string().min(1).default('Asia/Kolkata'),
  currency: z.string().min(3).default('INR'),
  address: z.string().optional(),
  signup_token: z.string().optional(),
});

const refreshSchema = z.object({
  refresh_token: z.string().min(10),
});

const logoutSchema = z.object({
  refresh_token: z.string().optional(),
});

const switchTenantSchema = z.object({
  tenant_id: z.string().uuid(),
});

const previewInviteSchema = z.object({
  invite_code: z.string().min(4),
});

const acceptInviteSchema = z.object({
  invite_code: z.string().min(4),
  name: z.string().min(1).max(120),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  password: z.string().min(8).optional(),
});

@Controller('api/v1')
export class TenantAuthController {
  constructor(@Inject(TenantAuthService) private readonly authService: TenantAuthService) {}

  @Post('auth/otp/request')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  requestOtp(@Body(new ZodValidationPipe(otpRequestSchema)) body: z.infer<typeof otpRequestSchema>) {
    return this.authService.requestOtp(body);
  }

  @Post('auth/otp/verify')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  verifyOtp(@Body(new ZodValidationPipe(otpVerifySchema)) body: z.infer<typeof otpVerifySchema>) {
    return this.authService.verifyOtp(body);
  }

  @Post('auth/login')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  login(@Body(new ZodValidationPipe(loginSchema)) body: z.infer<typeof loginSchema>) {
    return this.authService.loginPassword(body);
  }

  @Post('auth/password/reset')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: z.infer<typeof resetPasswordSchema>,
  ) {
    return this.authService.resetPassword(body);
  }

  @Post('auth/invitations/preview')
  @HttpCode(200)
  previewInvitation(
    @Body(new ZodValidationPipe(previewInviteSchema)) body: z.infer<typeof previewInviteSchema>,
  ) {
    return this.authService.previewInvitation(body.invite_code);
  }

  @Post('auth/invitations/accept')
  @HttpCode(200)
  acceptInvitation(
    @Body(new ZodValidationPipe(acceptInviteSchema)) body: z.infer<typeof acceptInviteSchema>,
  ) {
    return this.authService.acceptInvitation(body);
  }

  @Post('tenants')
  createWorkspace(
    @Body(new ZodValidationPipe(createTenantSchema)) body: z.infer<typeof createTenantSchema>,
  ) {
    return this.authService.createWorkspace(body);
  }

  @Post('auth/refresh')
  @HttpCode(200)
  refresh(@Body(new ZodValidationPipe(refreshSchema)) body: z.infer<typeof refreshSchema>) {
    return this.authService.refresh(body.refresh_token);
  }

  @Post('auth/logout')
  @HttpCode(200)
  @UseGuards(TenantAuthGuard)
  logout(@Body(new ZodValidationPipe(logoutSchema)) body: z.infer<typeof logoutSchema>) {
    return this.authService.logout(body?.refresh_token);
  }

  @Post('auth/switch-tenant')
  @HttpCode(200)
  @UseGuards(TenantAuthGuard)
  switchTenant(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(switchTenantSchema)) body: z.infer<typeof switchTenantSchema>,
  ) {
    return this.authService.switchTenant(req.tenantAuth!.userId, body.tenant_id);
  }

  @Get('me')
  @UseGuards(TenantAuthGuard)
  getMe(@Req() req: TenantRequest) {
    return this.authService.getMe(req.tenantAuth!);
  }
}
