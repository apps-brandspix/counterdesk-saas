import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { ClientSession } from 'mongodb';
import { COLLECTIONS, type IdempotencyKeyDoc } from '../../db/collections.js';
import { TenantRepositoryFactory } from '../../db/tenant-scoped.repository.js';
import { sha256Hex } from '../crypto/crypto.utils.js';
import { uuidv7 } from '../utils/uuid-v7.js';

@Injectable()
export class IdempotencyService {
  constructor(
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
  ) {}

  async runIdempotent<T>(params: {
    tenantId: string;
    key?: string;
    method: string;
    path: string;
    body: unknown;
    status?: number;
    session?: ClientSession;
    execute: () => Promise<T>;
  }): Promise<T> {
    const trimmedKey = params.key?.trim();
    if (!trimmedKey) {
      return params.execute();
    }

    const repo = this.repoFactory.forCollection<IdempotencyKeyDoc>(COLLECTIONS.IDEMPOTENCY_KEYS);
    const requestHash = sha256Hex(JSON.stringify(params.body ?? {}));

    const existing = await repo.findOne(
      params.tenantId,
      { key: trimmedKey, expires_at: { $gt: new Date() } },
      { session: params.session, includeDeleted: true },
    );

    if (existing) {
      if (existing.request_hash !== requestHash) {
        throw new ConflictException({
          code: 'idempotency_conflict',
          message: 'Idempotency-Key was already used with a different request payload',
        });
      }
      return existing.response_body as T;
    }

    const result = await params.execute();
    const now = new Date();
    await repo.insertOne(
      params.tenantId,
      {
        _id: uuidv7(),
        key: trimmedKey,
        method: params.method,
        path: params.path,
        request_hash: requestHash,
        status_code: params.status ?? 201,
        response_body: result,
        created_at: now,
        expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      },
      { session: params.session },
    );

    return result;
  }
}
