import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { decryptAesGcm, encryptAesGcm } from '../crypto/crypto.utils.js';
import type { AppEnv } from '../../config/env.schema.js';

@Injectable()
export class ClinicCryptoService {
  private readonly key: string;

  constructor(@Inject(ConfigService) config: ConfigService<AppEnv, true>) {
    this.key =
      config.get('CLINIC_ENCRYPTION_KEY', { infer: true }) ??
      config.get('JWT_TENANT_SECRET', { infer: true });
  }

  encryptField(isClinic: boolean, value: string | null | undefined): string | null {
    if (value === null || value === undefined) {
      return null;
    }
    if (!isClinic || value === '') {
      return value;
    }
    return `enc:v1:${encryptAesGcm(value, this.key)}`;
  }

  decryptField(value: string | null | undefined): string | null {
    if (value === null || value === undefined) {
      return null;
    }
    if (!value.startsWith('enc:v1:')) {
      return value;
    }
    try {
      return decryptAesGcm(value.slice(7), this.key);
    } catch {
      return '[encrypted]';
    }
  }
}
