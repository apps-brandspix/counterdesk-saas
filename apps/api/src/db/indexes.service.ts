import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Db } from 'mongodb';
import type { AppEnv } from '../config/env.schema.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import { COLLECTIONS } from './collections.js';

@Injectable()
export class IndexesService implements OnModuleInit {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(ConfigService) private readonly config: ConfigService<AppEnv, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('SKIP_HEALTH_DEPS', { infer: true })) {
      return;
    }
    await ensureDatabaseIndexes(this.db);
  }
}

export async function ensureDatabaseIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(COLLECTIONS.BUSINESS_TYPES).createIndex({ key: 1 }, { unique: true }),
    db.collection(COLLECTIONS.PLANS).createIndex({ key: 1 }, { unique: true }),
    db.collection(COLLECTIONS.TENANTS).createIndex({ status: 1, deleted_at: 1 }),
    db.collection(COLLECTIONS.SUBSCRIPTIONS).createIndex({ tenantId: 1 }, { unique: true }),
    db.collection(COLLECTIONS.INVOICES).createIndex({ tenantId: 1, issued_at: -1 }),
    db.collection(COLLECTIONS.INVOICES).createIndex({ invoice_number: 1 }, { unique: true }),
    db.collection(COLLECTIONS.PLATFORM_USERS).createIndex({ email: 1 }, { unique: true }),
    db.collection(COLLECTIONS.WEBHOOK_EVENTS).createIndex({ provider: 1, event_id: 1 }, { unique: true }),

    db.collection(COLLECTIONS.USERS).createIndex(
      { email: 1 },
      { unique: true, partialFilterExpression: { email: { $type: 'string' } } },
    ),
    db.collection(COLLECTIONS.USERS).createIndex(
      { phone: 1 },
      { unique: true, partialFilterExpression: { phone: { $type: 'string' } } },
    ),

    db.collection(COLLECTIONS.OTP_CHALLENGES).createIndex({ channel: 1, destination: 1, purpose: 1, created_at: -1 }),
    db.collection(COLLECTIONS.OTP_CHALLENGES).createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),

    db.collection(COLLECTIONS.REFRESH_TOKENS).createIndex({ token_hash: 1 }, { unique: true }),
    db.collection(COLLECTIONS.REFRESH_TOKENS).createIndex({ family_id: 1 }),
    db.collection(COLLECTIONS.REFRESH_TOKENS).createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),

    db.collection(COLLECTIONS.AUDIT_LOG).createIndex({ tenantId: 1, created_at: -1 }),
    db.collection(COLLECTIONS.AUDIT_LOG).createIndex({ actor_id: 1, created_at: -1 }),

    // Tenant-scoped collections (all start with tenantId)
    db.collection(COLLECTIONS.MEMBERSHIPS).createIndex({ tenantId: 1, user_id: 1 }, { unique: true }),
    db.collection(COLLECTIONS.MEMBERSHIPS).createIndex({ user_id: 1 }),

    db.collection(COLLECTIONS.INVITATIONS).createIndex({ invite_code: 1 }, { unique: true }),
    db.collection(COLLECTIONS.INVITATIONS).createIndex({ tenantId: 1, status: 1 }),

    db.collection(COLLECTIONS.CUSTOMERS).createIndex(
      { tenantId: 1, phone: 1 },
      { unique: true, partialFilterExpression: { deleted_at: null } },
    ),
    db.collection(COLLECTIONS.CUSTOMERS).createIndex({ tenantId: 1, updated_at: -1 }),

    db.collection(COLLECTIONS.APPOINTMENTS).createIndex({ tenantId: 1, scheduled_at: 1 }),
    db.collection(COLLECTIONS.APPOINTMENTS).createIndex({ tenantId: 1, practitioner_id: 1, scheduled_at: 1 }),
    db.collection(COLLECTIONS.APPOINTMENTS).createIndex({ tenantId: 1, updated_at: -1 }),

    db.collection(COLLECTIONS.SERVICE_CARDS).createIndex({ tenantId: 1, card_number: 1 }, { unique: true }),
    db.collection(COLLECTIONS.SERVICE_CARDS).createIndex({ tenantId: 1, status: 1, updated_at: -1 }),
    db.collection(COLLECTIONS.SERVICE_CARDS).createIndex({ tenantId: 1, customer_id: 1 }),

    db.collection(COLLECTIONS.CARD_EVENTS).createIndex({ tenantId: 1, card_id: 1, created_at: 1 }),
    db.collection(COLLECTIONS.MESSAGE_LOG).createIndex({ tenantId: 1, created_at: -1 }),
    db.collection(COLLECTIONS.MESSAGE_LOG).createIndex({ tenantId: 1, appointment_id: 1 }),
    db.collection(COLLECTIONS.MESSAGE_LOG).createIndex({ tenantId: 1, card_id: 1 }),

    db.collection(COLLECTIONS.MESSAGE_TEMPLATES).createIndex({ tenantId: 1, key: 1 }, { unique: true }),
    db.collection(COLLECTIONS.NUMBER_SEQUENCES).createIndex({ tenantId: 1 }, { unique: true }),
    db.collection(COLLECTIONS.DEVICES).createIndex({ tenantId: 1, user_id: 1, push_token: 1 }, { unique: true }),
    db.collection(COLLECTIONS.IDEMPOTENCY_KEYS).createIndex({ tenantId: 1, key: 1 }, { unique: true }),
    db.collection(COLLECTIONS.IDEMPOTENCY_KEYS).createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
  ]);
}
