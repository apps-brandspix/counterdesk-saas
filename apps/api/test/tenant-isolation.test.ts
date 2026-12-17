import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  COLLECTIONS,
  TENANT_SCOPED_COLLECTIONS,
  type CustomerDoc,
  type ServiceCardDoc,
  type TenantScopedDoc,
} from '../src/db/collections.js';
import { ensureDatabaseIndexes } from '../src/db/indexes.service.js';
import {
  MongoTransactionService,
  NumberSequenceRepository,
  TenantRepositoryFactory,
} from '../src/db/tenant-scoped.repository.js';
import { seedDevDatabase } from '../src/db/seed.js';
import { uuidv7 } from '../src/common/utils/uuid-v7.js';

function loadMongoUri(): string | undefined {
  if (process.env['TEST_MONGODB_URI']) return process.env['TEST_MONGODB_URI'];
  if (process.env['MONGODB_URI']) return process.env['MONGODB_URI'];
  for (const rel of ['.env', 'atlas-credentials.env', '../../.env', '../../atlas-credentials.env']) {
    const full = path.resolve(process.cwd(), rel);
    if (!existsSync(full)) continue;
    for (const rawLine of readFileSync(full, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      if (line.slice(0, eq).trim() === 'MONGODB_URI') {
        let val = line.slice(eq + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        return val;
      }
    }
  }
  return undefined;
}

const MONGO_URI = loadMongoUri();
const TEST_DB_NAME = `counterdesk_test_iso_${process.pid}`;

describe.skipIf(!MONGO_URI)('MongoDB Tenant Isolation & Data Layer', () => {
  let client: MongoClient;
  let db: Db;
  let repoFactory: TenantRepositoryFactory;
  let sequenceRepo: NumberSequenceRepository;
  let txService: MongoTransactionService;

  const tenantA = uuidv7();
  const tenantB = uuidv7();

  beforeAll(async () => {
    client = new MongoClient(MONGO_URI!, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db(TEST_DB_NAME);
    await db.dropDatabase();
    await ensureDatabaseIndexes(db);
    repoFactory = new TenantRepositoryFactory(db);
    sequenceRepo = new NumberSequenceRepository(db);
    txService = new MongoTransactionService(client);
  });

  afterAll(async () => {
    if (db) {
      await db.dropDatabase().catch(() => undefined);
    }
    if (client) {
      await client.close().catch(() => undefined);
    }
  });

  it('isolates reads, writes, updates, and soft-deletes across ALL tenant-scoped collections', async () => {
    const now = new Date();
    const appendOnlySet = new Set<string>([COLLECTIONS.CARD_EVENTS, COLLECTIONS.MESSAGE_LOG]);

    for (const colName of TENANT_SCOPED_COLLECTIONS) {
      const recordId = uuidv7();
      const baseDoc: Record<string, unknown> = {
        _id: recordId,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      };

      // Satisfy unique indexes per collection
      if (colName === COLLECTIONS.MEMBERSHIPS) {
        baseDoc['user_id'] = uuidv7();
        baseDoc['role'] = 'staff';
      } else if (colName === COLLECTIONS.INVITATIONS) {
        baseDoc['invite_code'] = `INV-${uuidv7()}`;
        baseDoc['status'] = 'pending';
      } else if (colName === COLLECTIONS.CUSTOMERS) {
        baseDoc['name'] = 'Tenant B Customer';
        baseDoc['phone'] = `+9198000${Math.floor(10000 + Math.random() * 89999)}`;
      } else if (colName === COLLECTIONS.SERVICE_CARDS) {
        baseDoc['card_number'] = `RC-${Math.floor(1000 + Math.random() * 9000)}`;
        baseDoc['customer_id'] = uuidv7();
      } else if (colName === COLLECTIONS.MESSAGE_TEMPLATES) {
        baseDoc['key'] = 'confirm';
        baseDoc['body'] = 'Hi {name}';
      } else if (colName === COLLECTIONS.DEVICES) {
        baseDoc['user_id'] = uuidv7();
        baseDoc['push_token'] = `tok-${uuidv7()}`;
      } else if (colName === COLLECTIONS.IDEMPOTENCY_KEYS) {
        baseDoc['key'] = `idem-${uuidv7()}`;
        baseDoc['expires_at'] = new Date(Date.now() + 60_000);
      }

      if (appendOnlySet.has(colName)) {
        const appendRepo = repoFactory.forAppendOnly<TenantScopedDoc>(colName);
        await appendRepo.insertOne(tenantB, baseDoc as Omit<TenantScopedDoc, 'tenantId'>);

        expect(await appendRepo.findById(tenantA, recordId)).toBeNull();
        expect(await appendRepo.findMany(tenantA, { tenantId: tenantB } as never)).toEqual([]);
        expect(await appendRepo.countDocuments(tenantA)).toBe(0);
        expect(await appendRepo.findById(tenantB, recordId)).not.toBeNull();
      } else {
        const repo = repoFactory.forCollection<TenantScopedDoc>(colName);
        await repo.insertOne(tenantB, baseDoc as Omit<TenantScopedDoc, 'tenantId'>);

        // Tenant A cannot read Tenant B's document even if attempting to spoof tenantId in filter
        expect(await repo.findById(tenantA, recordId)).toBeNull();
        expect(await repo.findOne(tenantA, { _id: recordId, tenantId: tenantB } as never)).toBeNull();
        expect(await repo.findMany(tenantA, { tenantId: tenantB } as never)).toEqual([]);
        expect(await repo.countDocuments(tenantA)).toBe(0);

        // Tenant A cannot update or soft-delete Tenant B's document
        expect(
          await repo.updateWithVersion(tenantA, recordId, 1, { updated_at: new Date() }),
        ).toBeNull();
        expect(await repo.softDeleteWithVersion(tenantA, recordId, 1)).toBeNull();

        // Tenant B still owns its intact record
        const bDoc = await repo.findById(tenantB, recordId);
        expect(bDoc).not.toBeNull();
        expect(bDoc?.tenantId).toBe(tenantB);
      }
    }
  });

  it('rejects empty tenantId in repository operations', async () => {
    const repo = repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
    await expect(repo.findMany('')).rejects.toThrow(/non-empty tenantId/);
  });

  it('enforces unique (tenantId, phone) for non-deleted customers and allows cross-tenant reuse', async () => {
    const repo = repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
    const now = new Date();
    const sharedPhone = '+919999900001';
    const c1Id = uuidv7();

    await repo.insertOne(tenantA, {
      _id: c1Id,
      name: 'Customer One',
      phone: sharedPhone,
      email: null,
      notes: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    // Duplicate phone in same tenant fails
    await expect(
      repo.insertOne(tenantA, {
        _id: uuidv7(),
        name: 'Duplicate',
        phone: sharedPhone,
        email: null,
        notes: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      }),
    ).rejects.toThrow(/E11000/);

    // Same phone in Tenant B succeeds
    const bCust = await repo.insertOne(tenantB, {
      _id: uuidv7(),
      name: 'Tenant B Same Phone',
      phone: sharedPhone,
      email: null,
      notes: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });
    expect(bCust.tenantId).toBe(tenantB);

    // Soft-delete Tenant A's customer, then re-inserting same phone in Tenant A succeeds
    await repo.softDeleteWithVersion(tenantA, c1Id, 1);
    const reAdded = await repo.insertOne(tenantA, {
      _id: uuidv7(),
      name: 'Re-added',
      phone: sharedPhone,
      email: null,
      notes: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });
    expect(reAdded.phone).toBe(sharedPhone);
  });

  it('allocates atomic sequential card numbers per tenant via $inc', async () => {
    const seqTenantA = uuidv7();
    const seqTenantB = uuidv7();

    const [a1, a2, a3, b1] = await Promise.all([
      sequenceRepo.allocateNext(seqTenantA, 'RC'),
      sequenceRepo.allocateNext(seqTenantA, 'RC'),
      sequenceRepo.allocateNext(seqTenantA, 'RC'),
      sequenceRepo.allocateNext(seqTenantB, 'PC'),
    ]);

    expect([a1.cardNumber, a2.cardNumber, a3.cardNumber].sort()).toEqual([
      'RC-1001',
      'RC-1002',
      'RC-1003',
    ]);
    expect(b1.cardNumber).toBe('PC-1001');
  });

  it('enforces optimistic concurrency version checks and rolls back failed transactions', async () => {
    const cardsRepo = repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);
    const eventsRepo = repoFactory.forAppendOnly<TenantScopedDoc>(COLLECTIONS.CARD_EVENTS);
    const txTenant = uuidv7();
    const cardId = uuidv7();
    const now = new Date();

    await cardsRepo.insertOne(txTenant, {
      _id: cardId,
      customer_id: uuidv7(),
      practitioner_id: null,
      card_number: 'RC-2001',
      item: 'Pixel 8',
      issue: 'Battery',
      status: 'new',
      total_minor: 200000,
      advance_minor: 0,
      balance_minor: 200000,
      due_date: null,
      warranty_days: 30,
      visits_total: null,
      visits_used: null,
      message_opened_at: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    // Stale version fails
    expect(await cardsRepo.updateWithVersion(txTenant, cardId, 99, { status: 'working' })).toBeNull();

    // Correct version succeeds and increments version
    const updated = await cardsRepo.updateWithVersion(txTenant, cardId, 1, { status: 'working' });
    expect(updated?.version).toBe(2);
    expect(updated?.status).toBe('working');

    // Transaction rollback check
    const rollbackCardId = uuidv7();
    await expect(
      txService.withTransaction(async (session) => {
        await cardsRepo.insertOne(
          txTenant,
          {
            _id: rollbackCardId,
            customer_id: uuidv7(),
            practitioner_id: null,
            card_number: 'RC-2002',
            item: 'Rollback Device',
            issue: 'Test',
            status: 'new',
            total_minor: 10000,
            advance_minor: 0,
            balance_minor: 10000,
            due_date: null,
            warranty_days: null,
            visits_total: null,
            visits_used: null,
            message_opened_at: null,
            created_at: now,
            updated_at: now,
            deleted_at: null,
            version: 1,
          },
          { session },
        );
        await eventsRepo.insertOne(
          txTenant,
          { _id: uuidv7(), created_at: now },
          { session },
        );
        throw new Error('Simulated transaction failure');
      }),
    ).rejects.toThrow('Simulated transaction failure');

    expect(await cardsRepo.findById(txTenant, rollbackCardId)).toBeNull();
    expect(await eventsRepo.countDocuments(txTenant)).toBe(0);
  });

  it('refuses to run dev seed when NODE_ENV=production', async () => {
    const prev = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    try {
      await expect(seedDevDatabase(db)).rejects.toThrow(/NODE_ENV=production/);
    } finally {
      process.env['NODE_ENV'] = prev;
    }
  });
});
