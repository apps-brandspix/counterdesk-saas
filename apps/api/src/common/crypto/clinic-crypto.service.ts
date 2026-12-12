import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PoolClient } from 'pg';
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

  async isClinicTenant(client: PoolClient, tenantId: string): Promise<boolean> {
    const { rows } = await client.query<{ key: string }>(
      `SELECT bt.key
         FROM tenants t
         JOIN business_types bt ON bt.id = t.business_type_id
        WHERE t.id = $1`,
      [tenantId],
    );
    return rows[0]?.key === 'clinic';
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
