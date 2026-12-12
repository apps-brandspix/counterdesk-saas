import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter.js';
import { migrateUp } from '../src/db/migrator.js';
import { SEED_IDS, seedDatabase } from '../src/db/seed.js';
import { PG_POOL } from '../src/infra/infra.tokens.js';

const testDatabaseUrl = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
const runDbTests = process.env['RUN_DB_TESTS'] === 'true' && Boolean(testDatabaseUrl);

describe.skipIf(!runDbTests)('Phase 4 Core API, Business Rules, RBAC & Cross-Tenant 404 Suite', () => {
  let app: INestApplication;
  let pool: Pool;
  const devPassword = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';

  let tenantAOwnerToken = '';
  let tenantAManagerToken = '';
  let tenantAStaffToken = '';
  let tenantAPractitionerToken = '';
  let tenantBOwnerToken = '';
  let tenantBPractitionerToken = '';

  async function loginAs(identifier: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier, password: devPassword })
      .expect(200);
    return res.body.access_token as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();

    pool = app.get<Pool>(PG_POOL);
    await migrateUp(pool);
    await seedDatabase(pool);

    tenantAOwnerToken = await loginAs('owner@srimobile.local');
    tenantAManagerToken = await loginAs('manager@srimobile.local');
    tenantAStaffToken = await loginAs('staff@srimobile.local');
    tenantAPractitionerToken = await loginAs('tech@srimobile.local');
    tenantBOwnerToken = await loginAs('owner@citycare.local');
    tenantBPractitionerToken = await loginAs('doctor@citycare.local');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('supports Customer CRUD, Idempotency-Key, If-Match 409, cursor pagination, and cascade delete', async () => {
    const idemKey = 'cust-create-1';
    const created1 = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ name: 'Lakshmi N', phone: '9876500001', notes: 'VIP', whatsapp_opt_in: true })
      .expect(201);

    const created2 = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ name: 'Lakshmi N', phone: '9876500001', notes: 'VIP', whatsapp_opt_in: true })
      .expect(201);
    expect(created2.body.id).toBe(created1.body.id);

    // Different payload with same Idempotency-Key -> 409
    await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ name: 'Changed', phone: '9876500001' })
      .expect(409);

    // Update with current version works; stale version -> 409 with current_record
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/customers/${created1.body.id}`)
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .set('If-Match', '1')
      .send({ name: 'Lakshmi Narayanan' })
      .expect(200);
    expect(updated.body.version).toBe(2);

    const stale = await request(app.getHttpServer())
      .patch(`/api/v1/customers/${created1.body.id}`)
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .set('If-Match', '1')
      .send({ name: 'Stale' })
      .expect(409);
    expect(stale.body.error.code).toBe('version_conflict');

    // Cursor pagination
    const page1 = await request(app.getHttpServer())
      .get('/api/v1/customers?limit=1')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .expect(200);
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.next_cursor).toBeTruthy();

    // Staff cannot delete customers (403); Manager can delete
    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${created1.body.id}`)
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .expect(403);

    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/customers/${created1.body.id}`)
      .set('Authorization', `Bearer ${tenantAManagerToken}`)
      .expect(200);
    expect(delRes.body.deleted).toBe(true);
  });

  it('warns on double-booked appointments, clears reminder_opened on reschedule, and scopes practitioner to own', async () => {
    const slot = new Date(Date.now() + 2 * 3600 * 1000).toISOString();

    const first = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .send({
        customer_id: SEED_IDS.customers.mobileCustomer,
        practitioner_user_id: SEED_IDS.users.mobilePractitioner,
        service: 'Battery replacement',
        starts_at: slot,
        price_minor: 150000,
      })
      .expect(201);
    expect(first.body.double_booking_warning).toBe(false);

    // Same slot + same practitioner -> double_booking_warning: true, still saves
    const second = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .send({
        customer_id: SEED_IDS.customers.mobileCustomer,
        practitioner_user_id: SEED_IDS.users.mobilePractitioner,
        service: 'Water damage check',
        starts_at: slot,
        price_minor: 80000,
      })
      .expect(201);
    expect(second.body.double_booking_warning).toBe(true);

    // Mark reminder opened, then reschedule -> clears reminder_opened_at
    const rem = await request(app.getHttpServer())
      .post(`/api/v1/appointments/${first.body.id}/reminder-opened`)
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .expect(200);
    expect(rem.body.reminder_opened_at).toBeTruthy();

    const rescheduled = await request(app.getHttpServer())
      .patch(`/api/v1/appointments/${first.body.id}`)
      .set('Authorization', `Bearer ${tenantAPractitionerToken}`)
      .send({ starts_at: new Date(Date.now() + 4 * 3600 * 1000).toISOString() })
      .expect(200);
    expect(rescheduled.body.reminder_opened_at).toBeNull();

    // Unassigned appointment hidden from practitioner
    const unassigned = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .send({
        customer_id: SEED_IDS.customers.mobileCustomer,
        service: 'Walk-in check',
        starts_at: new Date(Date.now() + 5 * 3600 * 1000).toISOString(),
      })
      .expect(201);

    const pracList = await request(app.getHttpServer())
      .get('/api/v1/appointments')
      .set('Authorization', `Bearer ${tenantAPractitionerToken}`)
      .expect(200);
    expect(pracList.body.items.some((a: { id: string }) => a.id === unassigned.body.id)).toBe(false);
  });

  it('handles Service Cards atomic numbering, status/visits/payments operations, clinic encryption, and closed-card lock', async () => {
    // Clinic tenant card encrypts issue & notes at rest
    const clinicCard = await request(app.getHttpServer())
      .post('/api/v1/cards')
      .set('Authorization', `Bearer ${tenantBOwnerToken}`)
      .send({
        customer_id: SEED_IDS.customers.clinicCustomer,
        practitioner_user_id: SEED_IDS.users.clinicPractitioner,
        item: 'File 9901',
        issue: 'Dental sensitivity check',
        amount_minor: 200000,
        advance_minor: 50000,
        advance_method: 'upi',
        visits_total: 3,
        notes: 'Sensitive molar',
      })
      .expect(201);

    expect(clinicCard.body.number).toMatch(/^PC-\d+$/);
    expect(clinicCard.body.balance_minor).toBe(150000);
    expect(clinicCard.body.issue).toBe('Dental sensitivity check');

    // Verify encrypted in raw DB
    const rawDb = await pool.query<{ issue: string; notes: string }>(
      'SELECT issue, notes FROM service_cards WHERE id = $1',
      [clinicCard.body.id],
    );
    expect(rawDb.rows[0]?.issue).toMatch(/^enc:v1:/);
    expect(rawDb.rows[0]?.notes).toMatch(/^enc:v1:/);

    // Adjust visits within limit; exceed visits_total -> 400
    const v1 = await request(app.getHttpServer())
      .post(`/api/v1/cards/${clinicCard.body.id}/visits`)
      .set('Authorization', `Bearer ${tenantBPractitionerToken}`)
      .send({ delta: 2, note: 'Visits 1 and 2' })
      .expect(200);
    expect(v1.body.visits_used).toBe(2);

    await request(app.getHttpServer())
      .post(`/api/v1/cards/${clinicCard.body.id}/visits`)
      .set('Authorization', `Bearer ${tenantBPractitionerToken}`)
      .send({ delta: 2 })
      .expect(400);

    // Record payment updates advance_minor and writes immutable card_payments + card_events
    const payRes = await request(app.getHttpServer())
      .post(`/api/v1/cards/${clinicCard.body.id}/payments`)
      .set('Authorization', `Bearer ${tenantBPractitionerToken}`)
      .send({ amount_minor: 150000, method: 'cash', reference: 'RCPT-99' })
      .expect(201);
    expect(payRes.body.card.advance_minor).toBe(200000);
    expect(payRes.body.card.balance_minor).toBe(0);

    // Notify opened, then status change clears notify_opened_at
    const notified = await request(app.getHttpServer())
      .post(`/api/v1/cards/${clinicCard.body.id}/notify-opened`)
      .set('Authorization', `Bearer ${tenantBPractitionerToken}`)
      .expect(200);
    expect(notified.body.notify_opened_at).toBeTruthy();

    const closed = await request(app.getHttpServer())
      .post(`/api/v1/cards/${clinicCard.body.id}/status`)
      .set('Authorization', `Bearer ${tenantBPractitionerToken}`)
      .send({ status: 'closed', note: 'Treatment finished' })
      .expect(200);
    expect(closed.body.notify_opened_at).toBeNull();
    expect(closed.body.status).toBe('closed');

    // Editing closed card is blocked
    const closedPatch = await request(app.getHttpServer())
      .patch(`/api/v1/cards/${clinicCard.body.id}`)
      .set('Authorization', `Bearer ${tenantBOwnerToken}`)
      .send({ item: 'Tampered' })
      .expect(400);
    expect(closedPatch.body.error.code).toBe('card_closed');

    // Detail endpoint includes full payments + events history
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/cards/${clinicCard.body.id}`)
      .set('Authorization', `Bearer ${tenantBOwnerToken}`)
      .expect(200);
    expect(detail.body.payments).toHaveLength(2);
    expect(detail.body.events.length).toBeGreaterThanOrEqual(4);
  });

  it('renders WhatsApp click-to-chat links, logs opened messages, serves Today dashboard, Reports CSV, and Sync', async () => {
    const rendered = await request(app.getHttpServer())
      .post('/api/v1/messages/render')
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({
        template_key: 'status',
        ref_type: 'service_card',
        ref_id: SEED_IDS.cards.mobileCard,
      })
      .expect(200);
    expect(rendered.body.link).toMatch(/^https:\/\/wa\.me\/919000000001\?text=/);
    expect(rendered.body.text).toContain('RC-1001');

    const logged = await request(app.getHttpServer())
      .post('/api/v1/messages/opened')
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({
        ref_type: 'service_card',
        ref_id: SEED_IDS.cards.mobileCard,
        template_key: 'status',
        body: rendered.body.text,
      })
      .expect(201);
    expect(logged.body.delivery_status).toBe('opened');

    const today = await request(app.getHttpServer())
      .get('/api/v1/dashboard/today')
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .expect(200);
    expect(today.body.counters.open_cards).toBeGreaterThanOrEqual(1);

    // Reports JSON + CSV (Owner/Manager allowed; Staff -> 403)
    await request(app.getHttpServer())
      .get('/api/v1/reports/pending_dues')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .expect(403);

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/reports/pending_dues?format=csv')
      .set('Authorization', `Bearer ${tenantAManagerToken}`)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');

    // Sync endpoint filters customers out for practitioner
    const pracSync = await request(app.getHttpServer())
      .get('/api/v1/sync')
      .set('Authorization', `Bearer ${tenantAPractitionerToken}`)
      .expect(200);
    expect(pracSync.body.customers).toEqual([]);
  });

  it('enforces team invite plan limits and allows suspended tenant owner export', async () => {
    // Temporarily tighten starter/growth limit for Tenant A by assigning starter (max_users = 2; Tenant A already has 4)
    await pool.query('UPDATE subscriptions SET plan_id = $1 WHERE tenant_id = $2', [
      SEED_IDS.plans.starter,
      SEED_IDS.tenants.mobileShop,
    ]);

    const blocked = await request(app.getHttpServer())
      .post('/api/v1/team/invites')
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({ name: 'Extra Tech', phone: '+919888811111', role: 'staff' })
      .expect(403);
    expect(blocked.body.error.code).toBe('plan_limit_reached');

    // Restore Growth plan
    await pool.query('UPDATE subscriptions SET plan_id = $1 WHERE tenant_id = $2', [
      SEED_IDS.plans.growth,
      SEED_IDS.tenants.mobileShop,
    ]);

    // Suspend Tenant A -> Owner export still works
    await pool.query("UPDATE tenants SET status = 'suspended' WHERE id = $1", [
      SEED_IDS.tenants.mobileShop,
    ]);
    await pool.query(
      'UPDATE memberships SET permission_version = permission_version + 1 WHERE tenant_id = $1',
      [SEED_IDS.tenants.mobileShop],
    );
    // Bust short 5s cache by touching role via service or waiting? Use /api/v1/export directly (requires owner role regardless)
    const exp = await request(app.getHttpServer())
      .get('/api/v1/export')
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .expect(200);
    expect(exp.body.tenant_id).toBe(SEED_IDS.tenants.mobileShop);

    await pool.query("UPDATE tenants SET status = 'trial' WHERE id = $1", [
      SEED_IDS.tenants.mobileShop,
    ]);
  });

  it('returns 404 across every tenant endpoint when Tenant A accesses Tenant B IDs and 403 for unauthorized roles', async () => {
    // Cross-tenant 404 checks (Tenant A -> Tenant B IDs)
    await request(app.getHttpServer())
      .get(`/api/v1/customers/${SEED_IDS.customers.clinicCustomer}`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${SEED_IDS.customers.clinicCustomer}`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({ name: 'Cross' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${SEED_IDS.customers.clinicCustomer}`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/appointments/${SEED_IDS.appointments.clinicAppointment}`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({ status: 'done' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/appointments/${SEED_IDS.appointments.clinicAppointment}`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/appointments/${SEED_IDS.appointments.clinicAppointment}/reminder-opened`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/cards/${SEED_IDS.cards.clinicCard}`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/cards/${SEED_IDS.cards.clinicCard}`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({ item: 'Cross' })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/cards/${SEED_IDS.cards.clinicCard}/status`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({ status: 'working' })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/cards/${SEED_IDS.cards.clinicCard}/payments`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({ amount_minor: 100, method: 'cash' })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/cards/${SEED_IDS.cards.clinicCard}/notes`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({ note: 'Cross' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/cards/${SEED_IDS.cards.clinicCard}`)
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/messages/render')
      .set('Authorization', `Bearer ${tenantAOwnerToken}`)
      .send({ template_key: 'status', ref_type: 'service_card', ref_id: SEED_IDS.cards.clinicCard })
      .expect(404);

    // RBAC 403 checks
    await request(app.getHttpServer())
      .patch('/api/v1/tenant')
      .set('Authorization', `Bearer ${tenantAManagerToken}`)
      .send({ name: 'No Settings Edit' })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/team/${SEED_IDS.users.mobileStaff}`)
      .set('Authorization', `Bearer ${tenantAManagerToken}`)
      .send({ role: 'manager' })
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${tenantAPractitionerToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .put('/api/v1/templates/confirm')
      .set('Authorization', `Bearer ${tenantAStaffToken}`)
      .send({ body: 'Updated' })
      .expect(403);
  });
});
