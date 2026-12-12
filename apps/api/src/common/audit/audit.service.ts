import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { PG_POOL } from '../../infra/infra.tokens.js';

export interface AuditEntry {
  actorType: 'platform_user' | 'tenant_user' | 'system' | 'webhook';
  actorId?: string | null;
  tenantId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}

@Injectable()
export class AuditService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async record(entry: AuditEntry, client?: PoolClient): Promise<void> {
    const runner = client ?? this.pool;
    await runner.query(
      `INSERT INTO audit_log (
        actor_type, actor_id, tenant_id, action, target_type, target_id,
        before_state, after_state, metadata, ip
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10)`,
      [
        entry.actorType,
        entry.actorId ?? null,
        entry.tenantId ?? null,
        entry.action,
        entry.targetType,
        entry.targetId ?? null,
        entry.beforeState ? JSON.stringify(entry.beforeState) : null,
        entry.afterState ? JSON.stringify(entry.afterState) : null,
        JSON.stringify(entry.metadata ?? {}),
        entry.ip ?? null,
      ],
    );
  }
}
