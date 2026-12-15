import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../infra/infra.tokens.js';
import { generateNumericOtp, normalizePhoneE164, sha256Hex } from '../common/crypto/crypto.utils.js';
import { maskEmail, maskPhone } from '../common/logging/pii-mask.js';

export type OtpChannel = 'sms' | 'email' | 'whatsapp';
export type OtpPurpose = 'login' | 'signup' | 'mfa_reset' | 'password_reset';

export interface OtpSender {
  send(channel: OtpChannel, destination: string, code: string): Promise<void>;
}

export const OTP_SENDER = Symbol('OTP_SENDER');

@Injectable()
export class LoggingOtpSender implements OtpSender {
  private readonly logger = new Logger(LoggingOtpSender.name);

  async send(channel: OtpChannel, destination: string, _code: string): Promise<void> {
    const masked = channel === 'email' ? maskEmail(destination) : maskPhone(destination);
    this.logger.log(`Dispatched ${channel} OTP to ${masked}`);
  }
}

@Injectable()
export class OtpService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(OTP_SENDER) private readonly sender: OtpSender,
  ) {}

  normalizeDestination(channel: OtpChannel, raw: string, countryCode = '91'): string {
    if (channel === 'email') {
      const normalized = raw.trim().toLowerCase();
      if (!normalized.includes('@')) {
        throw new BadRequestException({
          code: 'validation_failed',
          message: 'Invalid email address',
          fields: { destination: 'invalid' },
        });
      }
      return normalized;
    }

    try {
      return normalizePhoneE164(raw, countryCode);
    } catch {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Invalid phone number',
        fields: { destination: 'invalid' },
      });
    }
  }

  async requestOtp(params: {
    channel: OtpChannel;
    destination: string;
    purpose: OtpPurpose;
    countryCode?: string;
    ip?: string | null;
  }): Promise<{ normalizedDestination: string; expiresInSeconds: number }> {
    const normalized = this.normalizeDestination(
      params.channel,
      params.destination,
      params.countryCode,
    );
    const destinationHash = sha256Hex(`${params.channel}:${normalized}`);
    const code = generateNumericOtp(6);
    const codeHash = sha256Hex(`${destinationHash}:${code}`);
    const expiresInSeconds = 600;

    await this.pool.query(
      `INSERT INTO otp_challenges (channel, destination_hash, code_hash, purpose, expires_at, ip)
       VALUES ($1, $2, $3, $4, now() + interval '10 minutes', $5)`,
      [params.channel, destinationHash, codeHash, params.purpose, params.ip ?? null],
    );

    await this.sender.send(params.channel, normalized, code);
    return { normalizedDestination: normalized, expiresInSeconds };
  }

  async verifyOtp(params: {
    channel: OtpChannel;
    destination: string;
    code: string;
    purpose: OtpPurpose;
    countryCode?: string;
  }): Promise<{ normalizedDestination: string }> {
    const normalized = this.normalizeDestination(
      params.channel,
      params.destination,
      params.countryCode,
    );
    const destinationHash = sha256Hex(`${params.channel}:${normalized}`);

    const { rows } = await this.pool.query<{
      id: string;
      code_hash: string;
      attempts: number;
      expired: boolean;
    }>(
      `SELECT id, code_hash, attempts, (expires_at < now()) AS expired
         FROM otp_challenges
        WHERE destination_hash = $1
          AND purpose = $2
          AND consumed_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1`,
      [destinationHash, params.purpose],
    );

    const challenge = rows[0];
    if (!challenge || challenge.expired || challenge.attempts >= 5) {
      throw new UnauthorizedException({
        code: 'invalid_otp',
        message: 'OTP is invalid or expired',
      });
    }

    const candidateHash = sha256Hex(`${destinationHash}:${params.code.trim()}`);
    if (candidateHash !== challenge.code_hash) {
      await this.pool.query('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1', [
        challenge.id,
      ]);
      throw new UnauthorizedException({
        code: 'invalid_otp',
        message: 'OTP is invalid or expired',
      });
    }

    const consume = await this.pool.query(
      `UPDATE otp_challenges
          SET consumed_at = now()
        WHERE id = $1 AND consumed_at IS NULL
        RETURNING id`,
      [challenge.id],
    );

    if (consume.rowCount === 0) {
      throw new UnauthorizedException({
        code: 'invalid_otp',
        message: 'OTP already used',
      });
    }

    return { normalizedDestination: normalized };
  }
}
