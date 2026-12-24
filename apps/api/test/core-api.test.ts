import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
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
import { escapeCsvCell } from '../src/reports/reports.module.js';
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
const TEST_DB_NAME = `counterdesk_test_core_${process.pid}`;

describe.skipIf(!MONGO_URI)('Core Tenant APIs (Phase 4)', () => {
  let app: INestApplication;
  let client: MongoClient;
  let db: Db;
  let ownerToken = '';
  let techToken = '';
  let tenantBToken = '';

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

    const tenantBRes = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .send({
        business_name: 'Tenant B Salon',
        business_type_key: 'parlour',
        owner_name: 'Tenant B Owner',
        phone: '+919876599999',
        email: 'owner@tenantb.local',
        password: DEV_DEFAULT_PASSWORD,
      })
      .expect(201);
    tenantBToken = tenantBRes.body.access_token as string;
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

  it('handles customers CRUD, idempotency, optimistic concurrency, and cross-tenant 404', async () => {
    const idemKey = uuidv7();
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ name: 'Meera Iyer', phone: '9876511223', notes: 'VIP' })
      .expect(201);

    expect(createRes.body.phone_e164).toBe('+919876511223');
    const custId = createRes.body.id as string;

    // Idempotent retry returns exact same record
    const replayRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ name: 'Meera Iyer', phone: '9876511223', notes: 'VIP' })
      .expect(201);
    expect(replayRes.body.id).toBe(custId);

    // Cross-tenant GET returns 404
    await request(app.getHttpServer())
      .get(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);

    // Stale If-Match returns 409 with current
    const staleRes = await request(app.getHttpServer())
      .patch(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('If-Match', '99')
      .send({ name: 'Updated' })
      .expect(409);
    expect(staleRes.body.error.code).toBe('version_conflict');

    // Valid If-Match succeeds
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('If-Match', '1')
      .send({ name: 'Meera Iyer Updated' })
      .expect(200);
    expect(patchRes.body.version).toBe(2);
  });

  it('creates appointments with double-booking warning and clears reminder_opened on reschedule', async () => {
    const custRes = await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const custId = custRes.body.items[0].id as string;

    const teamRes = await request(app.getHttpServer())
      .get('/api/v1/team')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const techMember = (teamRes.body.members as Array<{ user_id: string; role: string }>).find(
      (m) => m.role === 'practitioner',
    )!;

    const slot = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const a1 = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customer_id: custId,
        service: 'Charging port',
        starts_at: slot,
        practitioner_user_id: techMember.user_id,
        price_minor: 150000,
      })
      .expect(201);
    expect(a1.body.double_booking_warning).toBe(false);

    // Same slot + same practitioner warns but still saves
    const a2 = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customer_id: custId,
        service: 'Software',
        starts_at: slot,
        practitioner_user_id: techMember.user_id,
        price_minor: 50000,
      })
      .expect(201);
    expect(a2.body.double_booking_warning).toBe(true);

    // Mark reminder opened, then reschedule -> clears reminder_opened_at
    await request(app.getHttpServer())
      .post(`/api/v1/appointments/${a1.body.id}/reminder-opened`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const newSlot = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
    const rescheduled = await request(app.getHttpServer())
      .patch(`/api/v1/appointments/${a1.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ starts_at: newSlot })
      .expect(200);
    expect(rescheduled.body.reminder_opened_at).toBeNull();
  });

  it('allocates atomic card numbers, records transactional payments/status, and enforces practitioner RBAC', async () => {
    const custRes = await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const custId = custRes.body.items[0].id as string;

    const teamRes = await request(app.getHttpServer())
      .get('/api/v1/team')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const techMember = (teamRes.body.members as Array<{ user_id: string; role: string }>).find(
      (m) => m.role === 'practitioner',
    )!;

    const cardRes = await request(app.getHttpServer())
      .post('/api/v1/cards')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customer_id: custId,
        practitioner_user_id: techMember.user_id,
        item: 'OnePlus 12',
        issue: 'Display flicker',
        amount_minor: 500000,
        advance_minor: 100000,
        warranty_days: 60,
      })
      .expect(201);

    expect(cardRes.body.number).toBe('RC-1002');
    expect(cardRes.body.balance_minor).toBe(400000);
    const cardId = cardRes.body.id as string;

    // Cross-tenant GET card returns 404
    await request(app.getHttpServer())
      .get(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);

    // Record payment
    const payRes = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardId}/payments`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amount_minor: 150000, method: 'upi', note: 'Part payment' })
      .expect(200);
    expect(payRes.body.advance_minor).toBe(250000);
    expect(payRes.body.balance_minor).toBe(250000);

    // Practitioner can list customers (200) but cannot delete customers or view reports (403)
    await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${techToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${techToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/reports')
      .set('Authorization', `Bearer ${techToken}`)
      .expect(403);

    // Practitioner CAN change status on their own card
    const statusRes = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardId}/status`)
      .set('Authorization', `Bearer ${techToken}`)
      .send({ status: 'ready' })
      .expect(200);
    expect(statusRes.body.status).toBe('ready');

    // Detail endpoint includes events & payments
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(detailRes.body.payments.length).toBe(2);
    expect(detailRes.body.events.length).toBeGreaterThanOrEqual(4);
  });

  it('renders WhatsApp links, logs opened messages, and serves Today, Shop, and Reports CSV', async () => {
    const custRes = await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const custId = custRes.body.items[0].id as string;

    const renderRes = await request(app.getHttpServer())
      .post('/api/v1/messages/render')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ template_key: 'thanks', customer_id: custId })
      .expect(200);
    expect(renderRes.body.wa_link).toContain('https://wa.me/');

    const openRes = await request(app.getHttpServer())
      .post('/api/v1/messages/opened')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ customer_id: custId, template_key: 'thanks' })
      .expect(201);
    expect(openRes.body.destination_masked).toContain('x');

    const todayRes = await request(app.getHttpServer())
      .get('/api/v1/dashboard/today')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(todayRes.body.counters).toBeDefined();

    const shopRes = await request(app.getHttpServer())
      .get('/api/v1/shop')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(shopRes.body.shop.business_name).toBe('Sri Mobile Repair');

    const reportRes = await request(app.getHttpServer())
      .get('/api/v1/reports')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(reportRes.body.summary.cards_opened).toBeGreaterThanOrEqual(1);

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/reports/export.csv')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(csvRes.text).toContain('"Metric","Value"');
    expect(escapeCsvCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"');
  });
});
