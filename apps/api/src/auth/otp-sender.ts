import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../config/env.schema.js';
import { maskEmail, maskPhone } from '../common/logging/pii-mask.js';

export const OTP_SENDER = Symbol('OTP_SENDER');

export interface OtpDeliveryPayload {
  channel: 'sms' | 'email' | 'whatsapp';
  destination: string;
  purpose: 'login' | 'signup' | 'password_reset';
  code: string;
  expiresInSeconds: number;
}

export interface OtpSender {
  send(payload: OtpDeliveryPayload): Promise<void>;
}

@Injectable()
export class DevConsoleOtpSender implements OtpSender {
  private readonly logger = new Logger('DevOtpSender');

  constructor(@Inject(ConfigService) private readonly config: ConfigService<AppEnv, true>) {}

  async send(payload: OtpDeliveryPayload): Promise<void> {
    const nodeEnv = this.config.get('NODE_ENV', { infer: true });
    if (nodeEnv === 'production') {
      const masked =
        payload.channel === 'email' ? maskEmail(payload.destination) : maskPhone(payload.destination);
      this.logger.warn(
        `No production OTP provider configured; cannot deliver ${payload.channel} OTP to ${masked}`,
      );
      return;
    }

    const masked =
      payload.channel === 'email' ? maskEmail(payload.destination) : maskPhone(payload.destination);
    console.log(
      `[DEV OTP] channel=${payload.channel} dest=${masked} purpose=${payload.purpose} code=${payload.code}`,
    );
  }
}
