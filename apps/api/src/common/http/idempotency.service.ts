import { ConflictException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { sha256Hex } from '../crypto/crypto.utils.js';

@Injectable()
export class IdempotencyService {
  async runIdempotent<T>(params: {
    client: PoolClient;
    tenantId: string;
    key?: string;
    method: string;
    path: string;
    body: unknown;
    status?: number;
    execute: () => Promise<T>;
  }): Promise<T> {
    const trimmedKey = params.key?.trim();
    if (!trimmedKey) {
      return params.execute();
    }

    const requestHash = sha256Hex(JSON.stringify(params.body ?? {}));

    const existing = await params.client.query<{
      request_hash: string;
      response_body: T;
    }>(
      `SELECT request_hash, response_body
         FROM idempotency_keys
        WHERE tenant_id = $1 AND key = $2 AND expires_at > now()`,
      [params.tenantId, trimmedKey],
    );

    const found = existing.rows[0];
    if (found) {
      if (found.request_hash !== requestHash) {
        throw new ConflictException({
          code: 'idempotency_conflict',
          message: 'Idempotency-Key was already used with a different request payload',
        });
      }
      return found.response_body;
    }

    const result = await params.execute();

    await params.client.query(
      `INSERT INTO idempotency_keys (tenant_id, key, method, path, request_hash, response_status, response_body, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, now() + interval '24 hours')
       ON CONFLICT (tenant_id, key) DO NOTHING`,
      [
        params.tenantId,
        trimmedKey,
        params.method,
        params.path,
        requestHash,
        params.status ?? 201,
        JSON.stringify(result),
      ],
    );

    return result;
  }
}
