import { createHmac } from 'node:crypto';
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
import { computeTotpCode } from '../src/common/crypto/crypto.utils.js';
import { MONGO_CLIENT, MONGO_DB } from '../src/infra/infra.tokens.js';

async function loginMasterWithMfa(app: INestApplication, email: string, password: string) {
  const loginRes = await request(app.getHttpServer())
    .post('/admin/v1/auth/login')
    .send({ email, password })
    .expect(200);
  if (!loginRes.body.mfa_required && loginRes.body.refresh_token) {
    return loginRes.body.access_token as string;
  }
  const pendingToken = loginRes.body.access_token as string;
  const setupRes = await request(app.getHttpServer())
    .post('/admin/v1/auth/mfa/setup')
    .set('Authorization', `Bearer ${pendingToken}`)
    .expect(200);
  const code = computeTotpCode(setupRes.body.secret as string, Math.floor(Date.now() / 1000 / 30));
  const verifyRes = await request(app.getHttpServer())
    .post('/admin/v1/auth/mfa/verify')
    .set('Authorization', `Bearer ${pendingToken}`)
    .send({ code })
    .expect(200);
  return verifyRes.body.access_token as string;
}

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
const TEST_DB_NAME = `counterdesk_test_admin_${process.pid}`;

describe.skipIf(!MONGO_URI)('Master Admin & Billing APIs (Phase 5)', () => {
  let app: INestApplication;
  let client: MongoClient;
  let db: Db;
  let masterToken = '';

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

    app = moduleRef.createNestApplication({ rawBody: true });
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();

    masterToken = await loginMasterWithMfa(app, 'admin@counterdesk.local', DEV_DEFAULT_PASSWORD);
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

  it('creates tenant from master, enforces suspend/reactivate immediately, and audits every action', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/admin/v1/tenants')
      .set('Authorization', `Bearer ${masterToken}`)
      .send({
        business_name: 'Master Created Clinic',
        business_type_key: 'clinic',
        owner_name: 'Dr. Kavita',
        owner_email: 'kavita@clinic.local',
        owner_password: DEV_DEFAULT_PASSWORD,
        plan_key: 'starter',
      })
      .expect(201);

    const tenantId = createRes.body.id as string;
    expect(tenantId).toBeTruthy();

    // Owner logs in
    const ownerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'kavita@clinic.local', password: DEV_DEFAULT_PASSWORD })
      .expect(200);
    const ownerToken = ownerLogin.body.access_token as string;

    // Master suspends tenant
    await request(app.getHttpServer())
      .post(`/admin/v1/tenants/${tenantId}/suspend`)
      .set('Authorization', `Bearer ${masterToken}`)
      .send({ reason: 'Non-payment review' })
      .expect(201);

    // Tenant write is immediately blocked (403), while read still works
    const blockedRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Patient A', phone: '+919800011111' })
      .expect(403);
    expect(blockedRes.body.error.code).toBe('tenant_suspended');

    await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // Master reactivates tenant -> write works
    await request(app.getHttpServer())
      .post(`/admin/v1/tenants/${tenantId}/reactivate`)
      .set('Authorization', `Bearer ${masterToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Patient A', phone: '+919800011111' })
      .expect(201);

    // Master changes plan to pro
    const patchPlan = await request(app.getHttpServer())
      .patch(`/admin/v1/tenants/${tenantId}`)
      .set('Authorization', `Bearer ${masterToken}`)
      .send({ plan_key: 'pro' })
      .expect(200);
    expect(patchPlan.body.plan_id).toBeTruthy();

    // Audit log captured all actions
    const auditRes = await request(app.getHttpServer())
      .get(`/admin/v1/audit-log?tenant_id=${tenantId}`)
      .set('Authorization', `Bearer ${masterToken}`)
      .expect(200);
    const actions = (auditRes.body.items as Array<{ action: string }>).map((a) => a.action);
    expect(actions).toContain('admin.tenant.created');
    expect(actions).toContain('admin.tenant.suspended');
    expect(actions).toContain('admin.tenant.reactivated');
    expect(actions).toContain('admin.tenant.updated');
  });

  it('issues read-only impersonation token and blocks mutations', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/admin/v1/tenants')
      .set('Authorization', `Bearer ${masterToken}`)
      .expect(200);
    const tenantId = listRes.body.items[0].id as string;

    const impRes = await request(app.getHttpServer())
      .post(`/admin/v1/tenants/${tenantId}/impersonate`)
      .set('Authorization', `Bearer ${masterToken}`)
      .send({ reason: 'Investigating ticket #402' })
      .expect(201);
    expect(impRes.body.read_only).toBe(true);
    const impToken = impRes.body.access_token as string;

    // Can read
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${impToken}`)
      .expect(200);
    expect(meRes.body.is_impersonation).toBe(true);

    // Cannot mutate
    const mutRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${impToken}`)
      .send({ name: 'Should Fail', phone: '+919800022222' })
      .expect(403);
    expect(mutRes.body.error.code).toBe('impersonation_read_only');
  });

  it('handles billing dev stub, idempotent webhooks, GST invoices PDF, and refunds', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/admin/v1/tenants')
      .set('Authorization', `Bearer ${masterToken}`)
      .expect(200);
    const tenantId = listRes.body.items[0].id as string;

    const ownerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@srimobile.local', password: DEV_DEFAULT_PASSWORD })
      .expect(200);
    const ownerToken = ownerLogin.body.access_token as string;

    // Checkout dev stub
    const checkoutRes = await request(app.getHttpServer())
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ plan_code: 'pro' })
      .expect(201);
    expect(checkoutRes.body.mode).toBe('dev_stub');

    // Signed Razorpay webhook creates GST invoice and deduplicates on replay
    const payload = JSON.stringify({
      id: 'evt_rzp_1001',
      event: 'invoice.paid',
      tenant_id: tenantId,
      amount_minor: 99900,
    });
    const sig = createHmac('sha256', process.env['RAZORPAY_WEBHOOK_SECRET']!)
      .update(payload)
      .digest('hex');

    const wh1 = await request(app.getHttpServer())
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(payload)
      .expect(200);
    expect(wh1.body.deduplicated).toBe(false);

    const wh2 = await request(app.getHttpServer())
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(payload)
      .expect(200);
    expect(wh2.body.deduplicated).toBe(true);

    // Master lists invoices & issues partial refund
    const invRes = await request(app.getHttpServer())
      .get('/admin/v1/invoices')
      .set('Authorization', `Bearer ${masterToken}`)
      .expect(200);
    const invoiceId = invRes.body.items[0]._id as string;

    const refRes = await request(app.getHttpServer())
      .post(`/admin/v1/invoices/${invoiceId}/refund`)
      .set('Authorization', `Bearer ${masterToken}`)
      .send({ amount_minor: 5000, reason: 'Goodwill adjustment' })
      .expect(200);
    expect(refRes.body.refunded_minor).toBe(5000);
  });

  it('enforces platform RBAC for support vs super_admin', async () => {
    await request(app.getHttpServer())
      .post('/admin/v1/platform-users')
      .set('Authorization', `Bearer ${masterToken}`)
      .send({
        email: 'support@counterdesk.local',
        name: 'Support Agent',
        role: 'support',
        password: DEV_DEFAULT_PASSWORD,
      })
      .expect(201);

    const supportToken = await loginMasterWithMfa(
      app,
      'support@counterdesk.local',
      DEV_DEFAULT_PASSWORD,
    );

    // Support can view overview, cannot manage plans
    await request(app.getHttpServer())
      .get('/admin/v1/overview')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/admin/v1/plans')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({
        key: 'hack',
        name: 'Hack',
        price_monthly_minor: 0,
        limits: { max_users: 1, max_appointments_per_month: 1, max_open_cards: 1 },
      })
      .expect(403);
  });
});
