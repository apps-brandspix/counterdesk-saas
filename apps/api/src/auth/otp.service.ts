import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Db } from 'mongodb';
import type { AppEnv } from '../config/env.schema.js';
import { COLLECTIONS, type OtpChallengeDoc } from '../db/collections.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import {
  generateNumericOtp,
  hmacSha256Hex,
  normalizePhoneE164,
  timingSafeEqualHex,
} from '../common/crypto/crypto.utils.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { OTP_SENDER, type OtpSender } from './otp-sender.js';

export type OtpChannel = 'sms' | 'email' | 'whatsapp';
export type OtpPurpose = 'login' | 'signup' | 'password_reset';

const OTP_TTL_SECONDS = 600;
const MAX_OTP_ATTEMPTS = 5;

@Injectable()
export class OtpService {
  private readonly hmacSecret: string;

  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(ConfigService) config: ConfigService<AppEnv, true>,
    @Inject(OTP_SENDER) private readonly sender: OtpSender,
  ) {
    this.hmacSecret =
      config.get('OTP_HMAC_SECRET', { infer: true }) ??
      config.get('JWT_TENANT_SECRET', { infer: true });
  }

  normalizeDestination(channel: OtpChannel, raw: string): string {
    if (channel === 'email') {
      const email = raw.trim().toLowerCase();
      if (!email.includes('@')) {
        throw new BadRequestException({ code: 'validation_failed', message: 'Invalid email' });
      }
      return email;
    }
    try {
      return normalizePhoneE164(raw);
    } catch {
      throw new BadRequestException({ code: 'validation_failed', message: 'Invalid phone number' });
    }
  }

  private hashOtp(channel: OtpChannel, destination: string, purpose: OtpPurpose, code: string): string {
    return hmacSha256Hex(`${channel}:${destination}:${purpose}:${code}`, this.hmacSecret);
  }

  async requestOtp(params: {
    channel: OtpChannel;
    destination: string;
    purpose?: OtpPurpose;
  }): Promise<{ sent: boolean; expires_in_seconds: number }> {
    const purpose: OtpPurpose = params.purpose ?? 'login';
    const destination = this.normalizeDestination(params.channel, params.destination);
    const code = generateNumericOtp(6);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_SECONDS * 1000);

    const doc: OtpChallengeDoc = {
      _id: uuidv7(),
      channel: params.channel,
      destination,
      purpose,
      code_hmac: this.hashOtp(params.channel, destination, purpose, code),
      attempts: 0,
      verified_at: null,
      expires_at: expiresAt,
      created_at: now,
    };

    await this.db.collection<OtpChallengeDoc>(COLLECTIONS.OTP_CHALLENGES).insertOne(doc);
    await this.sender.send({
      channel: params.channel,
      destination,
      purpose,
      code,
      expiresInSeconds: OTP_TTL_SECONDS,
    });

    return { sent: true, expires_in_seconds: OTP_TTL_SECONDS };
  }

  async verifyOtp(params: {
    channel: OtpChannel;
    destination: string;
    code: string;
    purpose: OtpPurpose;
  }): Promise<{ destination: string }> {
    const destination = this.normalizeDestination(params.channel, params.destination);
    const col = this.db.collection<OtpChallengeDoc>(COLLECTIONS.OTP_CHALLENGES);

    const challenge = await col.findOne(
      {
        channel: params.channel,
        destination,
        purpose: params.purpose,
        verified_at: null,
        expires_at: { $gt: new Date() },
      },
      { sort: { created_at: -1 } },
    );

    if (!challenge) {
      throw new UnauthorizedException({
        code: 'invalid_otp',
        message: 'OTP is invalid or expired',
      });
    }

    if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
      throw new UnauthorizedException({
        code: 'otp_attempts_exceeded',
        message: 'Too many invalid OTP attempts. Request a new code.',
      });
    }

    const candidateHmac = this.hashOtp(params.channel, destination, params.purpose, params.code.trim());
    const valid = timingSafeEqualHex(candidateHmac, challenge.code_hmac);

    if (!valid) {
      await col.updateOne({ _id: challenge._id }, { $inc: { attempts: 1 } });
      throw new UnauthorizedException({
        code: 'invalid_otp',
        message: 'OTP is invalid or expired',
      });
    }

    await col.updateOne({ _id: challenge._id }, { $set: { verified_at: new Date() } });
    return { destination };
  }
}
