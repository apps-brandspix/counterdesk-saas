import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { computeTotpCode } from '../src/common/crypto/crypto.utils.js';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter.js';
import { migrateUp } from '../src/db/migrator.js';
import { SEED_IDS, seedDatabase } from '../src/db/seed.js';
import { PG_POOL } from '../src/infra/infra.tokens.js';

const testDatabaseUrl = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
const runDbTests = process.env['RUN_DB_TESTS'] === 'true' && Boolean(testDatabaseUrl);

describe.skipIf(!runDbTests)('Phase 7 Master Dashboard API & Interlinking Suite', () => {
  let app: INestApplication;
  let pool: Pool;
  const devPassword = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';
  let superAdminToken = '';
  let supportToken = '';
  let tenantOwnerToken = '';

  async function loginMaster(email: string): Promise<string> {
    const login = await request(app.getHttpServer())
      .post('/admin/v1/auth/login')
      .send({ email, password: devPassword })
      .expect(200);

    if (!login.body.mfa_required && login.body.access_token) {
      return login.body.access_token as string;
    }

    const pending = login.body.access_token as string;
    const setup = await request(app.getHttpServer())
      .post('/admin/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${pending}`)
      .expect(200);
    const code = computeTotpCode(setup.body.secret as string, Math.floor(Date.now() / 1000 / 30));
    const verify = await request(app.getHttpServer())
      .post('/admin/v1/auth/mfa/verify')
      .set('Authorization', `Bearer ${pending}`)
      .send({ code })
      .expect(200);
    return verify.body.access_token as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();

    pool = app.get<Pool>(PG_POOL);
    await migrateUp(pool);
    await seedDatabase(pool);

    superAdminToken = await loginMaster('admin@counterdesk.local');

    // Create a support staff user via super_admin and sign in with MFA
    await request(app.getHttpServer())
      .post('/admin/v1/platform-users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        email: 'support@counterdesk.local',
        name: 'Asha Support',
        role: 'support',
        password: devPassword,
      })
      .expect(201);
    supportToken = await loginMaster('support@counterdesk.local');

    const ownerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@srimobile.local', password: devPassword })
      .expect(200);
    tenantOwnerToken = ownerLogin.body.access_token as string;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('enforces platform role matrix (support cannot edit plans/suspend, can impersonate)', async () => {
    await request(app.getHttpServer())
      .patch(`/admin/v1/plans/${SEED_IDS.plans.growth}`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ limits: { max_users: 3 } })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/admin/v1/tenants/${SEED_IDS.tenants.mobileShop}/suspend`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ reason: 'Unauthorized' })
      .expect(403);

    // Impersonation requires reason, issues read-only token, logs audit entry
    await request(app.getHttpServer())
      .post(`/admin/v1/tenants/${SEED_IDS.tenants.mobileShop}/impersonate`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ reason: '' })
      .expect(400);

    const impRes = await request(app.getHttpServer())
      .post(`/admin/v1/tenants/${SEED_IDS.tenants.mobileShop}/impersonate`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ reason: 'Investigating card numbering issue' })
      .expect(201);

    expect(impRes.body.read_only).toBe(true);
    const impToken = impRes.body.access_token as string;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${impToken}`)
      .expect(200);
    expect(meRes.body.session.is_read_only).toBe(true);

    // Read-only impersonation rejects writes with 403 impersonation_read_only
    const writeBlocked = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${impToken}`)
      .send({ name: 'Should Fail', phone: '+919999900001' })
      .expect(403);
    expect(writeBlocked.body.error.code).toBe('impersonation_read_only');
  });

  it('interlinks Master suspend/reactivate, plan limit lowering, and preset label edits with Tenant API', async () => {
    // 1. Suspend in Master -> Tenant write immediately returns 403 tenant_suspended
    await request(app.getHttpServer())
      .post(`/admin/v1/tenants/${SEED_IDS.tenants.mobileShop}/suspend`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Manual review' })
      .expect(201);

    const suspendedWrite = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .send({ name: 'Blocked', phone: '+919999900002' })
      .expect(403);
    expect(suspendedWrite.body.error.code).toBe('tenant_suspended');

    // Reactivate -> writes work again
    await request(app.getHttpServer())
      .post(`/admin/v1/tenants/${SEED_IDS.tenants.mobileShop}/reactivate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(201);

    // 2. Lower Growth plan max_users to 4 -> Tenant A (4 users) next invite blocked with plan_limit_reached
    await request(app.getHttpServer())
      .patch(`/admin/v1/plans/${SEED_IDS.plans.growth}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ limits: { max_users: 4, max_appointments_per_month: 1500, max_open_cards: 1000 } })
      .expect(200);

    const inviteBlocked = await request(app.getHttpServer())
      .post('/api/v1/team/invites')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .send({ name: 'Blocked Member', phone: '+919999900003', role: 'staff' })
      .expect(403);
    expect(inviteBlocked.body.error.code).toBe('plan_limit_reached');

    // Restore Growth limit to 6
    await request(app.getHttpServer())
      .patch(`/admin/v1/plans/${SEED_IDS.plans.growth}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ limits: { max_users: 6, max_appointments_per_month: 1500, max_open_cards: 1000 } })
      .expect(200);

    // 3. Change preset label in Master -> Tenant /me immediately reflects updated label
    await request(app.getHttpServer())
      .patch(`/admin/v1/business-types/${SEED_IDS.businessTypes.mobileRepair}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ card_label: 'Job sheet' })
      .expect(200);

    const meAfterPreset = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${tenantOwnerToken}`)
      .expect(200);
    expect(meAfterPreset.body.preset.card_label).toBe('Job sheet');

    // Restore preset label
    await request(app.getHttpServer())
      .patch(`/admin/v1/business-types/${SEED_IDS.businessTypes.mobileRepair}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ card_label: 'Repair card' })
      .expect(200);

    // Audit log captured all actions
    const audit = await request(app.getHttpServer())
      .get(`/admin/v1/audit-log?tenant=${SEED_IDS.tenants.mobileShop}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const actions = (audit.body.items as Array<{ action: string }>).map((a) => a.action);
    expect(actions).toContain('support.impersonation_started');
    expect(actions).toContain('tenant.suspended');
    expect(actions).toContain('tenant.reactivated');
  });
});
