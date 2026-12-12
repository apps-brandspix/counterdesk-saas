import { Body, Controller, Get, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import {
  AllowPendingMfa,
  MasterAuthGuard,
  type MasterRequest,
} from './guards/master-auth.guard.js';
import { MasterPermissionGuard } from './guards/master-permission.guard.js';
import { MasterAuthService } from './master-auth.service.js';

const masterLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  totp_code: z.string().regex(/^\d{6}$/).optional(),
});

const mfaVerifySchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Must be a 6-digit authenticator code'),
});

const masterRefreshSchema = z.object({
  refresh_token: z.string().min(16),
});

@Controller(['admin/v1', 'api/admin/v1'])
@UseGuards(RateLimitGuard)
export class MasterAuthController {
  constructor(@Inject(MasterAuthService) private readonly auth: MasterAuthService) {}

  @Post('auth/login')
  @HttpCode(200)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  login(
    @Body(new ZodValidationPipe(masterLoginSchema)) body: z.infer<typeof masterLoginSchema>,
    @Req() req: Request,
  ) {
    return this.auth.login({
      email: body.email,
      password: body.password,
      totpCode: body.totp_code,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('auth/mfa/setup')
  @HttpCode(200)
  @UseGuards(MasterAuthGuard)
  @AllowPendingMfa()
  setupMfa(@Req() req: MasterRequest) {
    return this.auth.setupMfa(req.masterAuth!);
  }

  @Post('auth/mfa/verify')
  @HttpCode(200)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  @UseGuards(MasterAuthGuard)
  @AllowPendingMfa()
  verifyMfa(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(mfaVerifySchema)) body: z.infer<typeof mfaVerifySchema>,
  ) {
    return this.auth.verifyMfa(req.masterAuth!, body.code, req.ip);
  }

  @Post('auth/refresh')
  @HttpCode(200)
  refresh(@Body(new ZodValidationPipe(masterRefreshSchema)) body: z.infer<typeof masterRefreshSchema>) {
    return this.auth.refresh(body.refresh_token);
  }

  @Post('auth/logout')
  @HttpCode(200)
  @UseGuards(MasterAuthGuard)
  @AllowPendingMfa()
  logout(@Req() req: MasterRequest) {
    return this.auth.logout(req.masterAuth!);
  }

  @Get('me')
  @UseGuards(MasterAuthGuard, MasterPermissionGuard)
  getMe(@Req() req: MasterRequest) {
    return this.auth.getMe(req.masterAuth!);
  }
}
