import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { MongoClient, type Db } from 'mongodb';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter.js';
import { DEV_DEFAULT_PASSWORD, seedDevDatabase } from '../src/db/seed.js';
import { MONGO_CLIENT, MONGO_DB } from '../src/infra/infra.tokens.js';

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
const TEST_DB_NAME = `counterdesk_test_sync_${process.pid}`;

describe.skipIf(!MONGO_URI)('Delta Sync, Devices & SSE Realtime (Phase 6)', () => {
  let app: INestApplication;
  let client: MongoClient;
  let db: Db;
  let ownerToken = '';
  let techToken = '';
  let baseUrl = '';

  beforeAll(async () => {
    process.env['SKIP_HEALTH_DEPS'] = 'false';
    client = new MongoClient(MONGO_URI!, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db(TEST_DB_NAME);
    await db.dropDatabase();
    await seedDevDatabase(db);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MONGO_CLIENT)
      .useValue(client)
      .overrideProvider(MONGO_DB)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
    await app.listen(0);
    const addr = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const ownerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@srimobile.local', password: DEV_DEFAULT_PASSWORD })
      .expect(200);
    ownerToken = ownerLogin.body.access_token as string;

    const techLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'tech@srimobile.local', password: DEV_DEFAULT_PASSWORD })
      .expect(200);
    techToken = techLogin.body.access_token as string;
  });

  afterAll(async () => {
    if (db) {
      await db.dropDatabase().catch(() => undefined);
    }
    await app?.close();
    if (client) {
      await client.close().catch(() => undefined);
    }
  });

  it('returns delta sync cursor and tracks creations/deletions, filtered by role', async () => {
    const initSync = await request(app.getHttpServer())
      .get('/api/v1/sync')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(initSync.body.cursor).toBeTruthy();
    expect(initSync.body.customers.length).toBeGreaterThanOrEqual(2);

    const cursor1 = initSync.body.cursor as string;

    // Create & soft-delete a customer
    const created = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Sync User', phone: '+919876501234' })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${created.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const deltaSync = await request(app.getHttpServer())
      .get(`/api/v1/sync?cursor=${encodeURIComponent(cursor1)}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const deletedRow = (deltaSync.body.customers as Array<{ id: string; deleted_at: string | null }>).find(
      (c) => c.id === created.body.id,
    );
    expect(deletedRow).toBeDefined();
    expect(deletedRow?.deleted_at).not.toBeNull();

    // Practitioner receives shared customer directory in /sync per EMPLOYEE_PERMISSIONS
    const techSync = await request(app.getHttpServer())
      .get('/api/v1/sync')
      .set('Authorization', `Bearer ${techToken}`)
      .expect(200);
    expect(Array.isArray(techSync.body.customers)).toBe(true);
    expect(techSync.body.customers.length).toBeGreaterThanOrEqual(2);
  });

  it('registers and unregisters push devices', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ platform: 'web', push_token: 'web-push-token-1234567890' })
      .expect(201);
    expect(reg.body.id).toBeTruthy();

    await request(app.getHttpServer())
      .delete(`/api/v1/devices/${reg.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
  });

  it('pushes SSE card.changed event to owner when technician updates a card', async () => {
    const cardsRes = await request(app.getHttpServer())
      .get('/api/v1/cards')
      .set('Authorization', `Bearer ${techToken}`)
      .expect(200);
    const cardId = cardsRes.body.items[0].id as string;

    const received = await new Promise<string>((resolve, reject) => {
      let triggered = false;
      const req = http.get(
        `${baseUrl}/api/v1/events/stream`,
        { headers: { Authorization: `Bearer ${ownerToken}` } },
        (res) => {
          let buf = '';
          res.on('data', (chunk: Buffer) => {
            buf += chunk.toString('utf8');
            if (buf.includes('event: connected') && !triggered) {
              triggered = true;
              void fetch(`${baseUrl}/api/v1/cards/${cardId}/status`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${techToken}`,
                },
                body: JSON.stringify({ status: 'ready' }),
              });
            }
            if (buf.includes('event: card.changed')) {
              req.destroy();
              resolve(buf);
            }
          });
        },
      );
      req.on('error', (err) => {
        if (!err.message.includes('socket hang up')) reject(err);
      });
      setTimeout(() => {
        req.destroy();
        reject(new Error('Timed out waiting for SSE card.changed event'));
      }, 8000);
    });

    expect(received).toContain('event: card.changed');
    expect(received).toContain(cardId);
  });
});
