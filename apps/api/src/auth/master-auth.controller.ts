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
import { MasterAuthGuard, type MasterRequest } from './guards/master-auth.guard.js';
import { MasterMfaPendingGuard } from './guards/master-mfa-pending.guard.js';
import { MasterAuthService } from './master-auth.service.js';

const masterLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  totp_code: z.string().optional(),
  recovery_code: z.string().optional(),
});

const mfaVerifySchema = z
  .object({
    code: z
      .string()
      .regex(/^\d{6}$/, 'TOTP code must be 6 digits')
      .optional(),
    recovery_code: z.string().min(8).max(32).optional(),
  })
  .refine((v) => Boolean(v.code || v.recovery_code), {
    message: 'TOTP code or recovery code is required',
  });

const changePasswordSchema = z.object({
  current_password: z.string().min(6),
  new_password: z.string().min(12, 'New password must be at least 12 characters'),
});

const refreshSchema = z.object({
  refresh_token: z.string().min(10),
});

const logoutSchema = z.object({
  refresh_token: z.string().optional(),
});

@Controller('admin/v1')
export class MasterAuthController {
  constructor(@Inject(MasterAuthService) private readonly masterAuth: MasterAuthService) {}

  @Post('auth/login')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  login(
    @Body(new ZodValidationPipe(masterLoginSchema)) body: z.infer<typeof masterLoginSchema>,
    @Req() req: MasterRequest,
  ) {
    return this.masterAuth.login({ ...body, ip: req.ip });
  }

  @Post('auth/mfa/setup')
  @HttpCode(200)
  @UseGuards(MasterMfaPendingGuard, RateLimitGuard)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  setupMfa(@Req() req: MasterRequest) {
    return this.masterAuth.setupMfa(req.masterAuth!);
  }

  @Post('auth/mfa/verify')
  @HttpCode(200)
  @UseGuards(MasterMfaPendingGuard, RateLimitGuard)
  @RateLimit({ max: 10, windowSec: 60, keyBy: 'ip' })
  verifyMfa(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(mfaVerifySchema)) body: z.infer<typeof mfaVerifySchema>,
  ) {
    return this.masterAuth.verifyMfa(req.masterAuth!, body, req.ip);
  }

  @Post('auth/change-password')
  @HttpCode(200)
  @UseGuards(MasterAuthGuard)
  changePassword(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: z.infer<typeof changePasswordSchema>,
  ) {
    return this.masterAuth.changePassword(req.masterAuth!, body, req.ip);
  }

  @Post('auth/refresh')
  @HttpCode(200)
  refresh(@Body(new ZodValidationPipe(refreshSchema)) body: z.infer<typeof refreshSchema>) {
    return this.masterAuth.refresh(body.refresh_token);
  }

  @Post('auth/logout')
  @HttpCode(200)
  @UseGuards(MasterAuthGuard)
  logout(
    @Req() req: MasterRequest,
    @Body(new ZodValidationPipe(logoutSchema)) body: z.infer<typeof logoutSchema>,
  ) {
    return this.masterAuth.logout(req.masterAuth!, body?.refresh_token, req.ip);
  }

  @Get('me')
  @UseGuards(MasterAuthGuard)
  getMe(@Req() req: MasterRequest) {
    return this.masterAuth.getMe(req.masterAuth!);
  }
}
