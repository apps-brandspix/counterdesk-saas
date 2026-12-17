import { Inject, Injectable } from '@nestjs/common';
import type { ClientSession, Db } from 'mongodb';
import { COLLECTIONS, type AuditLogDoc } from '../../db/collections.js';
import { MONGO_DB } from '../../infra/infra.tokens.js';
import { uuidv7 } from '../utils/uuid-v7.js';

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
  constructor(@Inject(MONGO_DB) private readonly db: Db) {}

  async record(entry: AuditEntry, session?: ClientSession): Promise<void> {
    const doc: AuditLogDoc = {
      _id: uuidv7(),
      actor_type: entry.actorType,
      actor_id: entry.actorId ?? null,
      tenantId: entry.tenantId ?? null,
      action: entry.action,
      target_type: entry.targetType,
      target_id: entry.targetId ?? null,
      before_state: entry.beforeState ?? null,
      after_state: entry.afterState ?? null,
      metadata: entry.metadata ?? {},
      ip: entry.ip ?? null,
      created_at: new Date(),
    };
    await this.db.collection<AuditLogDoc>(COLLECTIONS.AUDIT_LOG).insertOne(doc, { session });
  }
}
