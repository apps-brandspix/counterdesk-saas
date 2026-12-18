import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { MongoClient, type Db } from 'mongodb';
import request from 'supertest';
import {
  TENANT_CAPABILITIES,
  TENANT_PERMISSIONS,
  canTenant,
} from '@counterdesk/contracts/permissions';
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
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        return val;
      }
    }
  }
  return undefined;
}

describe('Employee Permission Matrix (Config Table)', () => {
  it('grants owner full access to every tenant capability', () => {
    for (const cap of TENANT_CAPABILITIES) {
      expect(TENANT_PERMISSIONS.owner[cap]).toBe('all');
      expect(canTenant('owner', cap)).toBe(true);
    }
  });

  it('enforces exact allowed and forbidden capabilities for employee roles', () => {
    const allowed: Array<keyof (typeof TENANT_PERMISSIONS)['staff']> = [
      'today.view',
      'customers.view',
      'customers.create',
      'customers.edit',
      'appointments.view',
      'appointments.create',
      'appointments.edit',
      'cards.view',
      'cards.create',
      'cards.edit',
      'cards.change_status',
      'cards.adjust_visits',
      'cards.record_payment',
      'cards.add_note',
      'messages.open_whatsapp',
    ];
    const forbidden: Array<keyof (typeof TENANT_PERMISSIONS)['staff']> = [
      'appointments.delete',
      'customers.delete',
      'cards.delete',
      'cards.refund_discount',
      'reports.view',
      'reports.export_csv',
      'reports.money_totals',
      'data.export',
      'team.view',
      'team.invite',
      'team.manage_roles',
      'team.deactivate',
      'settings.view',
      'settings.edit',
      'templates.view',
      'templates.edit',
      'billing.view',
      'billing.manage',
    ];

    for (const role of ['manager', 'staff', 'practitioner'] as const) {
      for (const cap of allowed) {
        expect(canTenant(role, cap)).toBe(true);
      }
      for (const cap of forbidden) {
        expect(TENANT_PERMISSIONS[role][cap]).toBe('none');
        expect(canTenant(role, cap)).toBe(false);
      }
      expect(TENANT_PERMISSIONS[role]['today.view']).toBe('own');
    }
  });
});

const MONGO_URI = loadMongoUri();
const TEST_DB_NAME = `counterdesk_test_rbac_${process.pid}`;

describe.skipIf(!MONGO_URI)('Employee RBAC & Cross-Tenant API Enforcement', () => {
  let app: INestApplication;
  let client: MongoClient;
  let db: Db;
  let ownerToken = '';
  let employeeToken = '';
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
    employeeToken = techLogin.body.access_token as string;

    const tenantBRes = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .send({
        business_name: 'Tenant B Salon',
        business_type_key: 'parlour',
        owner_name: 'Tenant B Owner',
        phone: '+919876599998',
        email: 'owner@tenantb-rbac.local',
        password: DEV_DEFAULT_PASSWORD,
      })
      .expect(201);
    tenantBToken = tenantBRes.body.access_token as string;
  });

  afterAll(async () => {
    if (db) {
      await db.dropDatabase().catch(() => undefined);
    }
    if (client) {
      await client.close().catch(() => undefined);
    }
    if (app) {
      await app.close();
    }
  });

  it('allows employee permitted actions, hides money totals, blocks forbidden actions with 403, allows owner, and isolates tenants (404)', async () => {
    // 1. Employee CAN: view Today (own work) without money totals
    const empToday = await request(app.getHttpServer())
      .get('/api/v1/dashboard/today')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(200);
    expect(empToday.body.counters.balance_due_minor).toBeNull();

    // Owner CAN: view Today with money totals
    const ownerToday = await request(app.getHttpServer())
      .get('/api/v1/dashboard/today')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(typeof ownerToday.body.counters.balance_due_minor).toBe('number');

    // 2. Employee CAN: view & add customers
    await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(200);

    const custRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ name: 'Emp Created Customer', phone: '+919876500111' })
      .expect(201);
    const customerId = custRes.body.id as string;

    // 3. Employee CAN: create & update own appointment
    const apptRes = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        customer_id: customerId,
        service: 'Display check',
        starts_at: new Date(Date.now() + 3600_000).toISOString(),
        price_minor: 50000,
      })
      .expect(201);
    const apptId = apptRes.body.id as string;

    await request(app.getHttpServer())
      .patch(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .set('If-Match', '1')
      .send({ status: 'confirmed' })
      .expect(200);

    // 4. Employee CAN: create/update card, change status, record payment, send WhatsApp
    const cardRes = await request(app.getHttpServer())
      .post('/api/v1/cards')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        customer_id: customerId,
        item: 'Pixel 8',
        issue: 'Battery',
        amount_minor: 150000,
      })
      .expect(201);
    const cardId = cardRes.body.id as string;

    await request(app.getHttpServer())
      .patch(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .set('If-Match', '1')
      .send({ amount_minor: 200000 }) // increasing total is allowed; discount is forbidden
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardId}/status`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .set('If-Match', '2')
      .send({ status: 'working' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardId}/payments`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .set('If-Match', '3')
      .send({ amount_minor: 50000, method: 'upi' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/messages/render')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ template_key: 'status', card_id: cardId })
      .expect(200);

    // 5. Employee CANNOT: every forbidden action returns 403
    await request(app.getHttpServer())
      .patch(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .set('If-Match', '4')
      .send({ amount_minor: 100000 }) // discount / reducing total
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/reports')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/reports/export.csv')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/team')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/team/invite')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ name: 'Blocked Invite', phone: '+919876511122', role: 'staff' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/shop')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/shop')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ business_name: 'Hacked Shop' })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/shop/export')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/messages/templates')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/billing/plans')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/billing/subscription')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ plan_key: 'growth', billing_cycle: 'monthly', provider: 'razorpay' })
      .expect(403);

    // 6. Tenant B cannot touch Tenant A's records (404)
    await request(app.getHttpServer())
      .get(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .expect(404);

    // 7. Owner CAN perform all shop-level & delete actions
    await request(app.getHttpServer())
      .get('/api/v1/reports')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/team')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/shop')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/messages/templates')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/billing/plans')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('If-Match', '4')
      .send({ amount_minor: 100000 }) // Owner can apply discount
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${customerId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
  });
});
