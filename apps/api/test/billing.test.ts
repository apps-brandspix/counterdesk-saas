import 'reflect-metadata';
import { createHmac } from 'node:crypto';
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

function signRazorpay(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body, 'utf8').digest('hex');
}

function signStripe(body: string, secret: string): string {
  const ts = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', secret).update(`${ts}.${body}`, 'utf8').digest('hex');
  return `t=${ts},v1=${v1}`;
}

const testDatabaseUrl = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
const runDbTests = process.env['RUN_DB_TESTS'] === 'true' && Boolean(testDatabaseUrl);

describe.skipIf(!runDbTests)('Phase 6 Billing, Webhooks, Idempotency & GST Invoices', () => {
  let app: INestApplication;
  let pool: Pool;
  const devPassword = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';
  const rzpSecret = process.env['RAZORPAY_WEBHOOK_SECRET'] ?? 'rzp_test_webhook_secret';
  const stripeSecret = process.env['STRIPE_WEBHOOK_SECRET'] ?? 'whsec_test_stripe_secret';
  let ownerToken = '';
  let staffToken = '';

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

    const ownerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@srimobile.local', password: devPassword })
      .expect(200);
    ownerToken = ownerLogin.body.access_token as string;

    const staffLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'staff@srimobile.local', password: devPassword })
      .expect(200);
    staffToken = staffLogin.body.access_token as string;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('restricts billing endpoints to Owner only (403 for Staff/Manager)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/billing/subscription')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    const subRes = await request(app.getHttpServer())
      .get('/api/v1/billing/subscription')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(subRes.body.subscription.plan_code).toBe('growth');
  });

  it('applies coupons on checkout and rejects invalid webhook signatures', async () => {
    await pool.query(
      `INSERT INTO coupons (code, discount_type, discount_value, active)
       VALUES ('SAVE20', 'percent', 20, true)
       ON CONFLICT (code) DO NOTHING`,
    );

    const checkout = await request(app.getHttpServer())
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ plan_code: 'pro', billing_period: 'month', coupon_code: 'SAVE20' })
      .expect(201);

    expect(checkout.body.gateway).toBe('razorpay');
    expect(checkout.body.discount_minor).toBe(Math.round((199900 * 20) / 100));
    expect(checkout.body.tax_minor).toBeGreaterThan(0);

    // Invalid Razorpay signature -> 401
    await request(app.getHttpServer())
      .post('/webhooks/razorpay')
      .set('x-razorpay-signature', 'bad-sig')
      .send({ id: 'evt_bad', event: 'payment.captured' })
      .expect(401);

    // Invalid Stripe signature -> 401
    await request(app.getHttpServer())
      .post('/webhooks/stripe')
      .set('stripe-signature', 't=123,v1=bad')
      .send({ id: 'evt_stripe_bad', type: 'invoice.paid' })
      .expect(401);
  });

  it('transitions tenant past_due -> suspended on repeated failed webhooks, then restores active + issues sequential GST PDF invoice on payment', async () => {
    // 1st failure -> past_due
    const fail1 = JSON.stringify({
      id: 'evt_rzp_fail_1',
      event: 'invoice.payment_failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_fail_1',
            amount: 99900,
            currency: 'INR',
            error_description: 'Insufficient funds',
            notes: { tenant_id: SEED_IDS.tenants.mobileShop },
          },
        },
      },
    });
    await request(app.getHttpServer())
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signRazorpay(fail1, rzpSecret))
      .send(fail1)
      .expect(200);

    // Duplicate event idempotently ignored
    const dupRes = await request(app.getHttpServer())
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signRazorpay(fail1, rzpSecret))
      .send(fail1)
      .expect(200);
    expect(dupRes.body.duplicate).toBe(true);

    const afterFail1 = await request(app.getHttpServer())
      .get('/api/v1/billing/subscription')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(afterFail1.body.subscription.status).toBe('past_due');

    // Halted webhook -> suspended -> customer creation immediately blocked with 403 tenant_suspended
    const halted = JSON.stringify({
      id: 'evt_rzp_halted',
      event: 'subscription.halted',
      payload: {
        subscription: {
          entity: {
            id: 'sub_halted',
            notes: { tenant_id: SEED_IDS.tenants.mobileShop },
          },
        },
      },
    });
    await request(app.getHttpServer())
      .post('/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signRazorpay(halted, rzpSecret))
      .send(halted)
      .expect(200);

    const blockedWrite = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Blocked While Suspended', phone: '+919888800001' })
      .expect(403);
    expect(blockedWrite.body.error.code).toBe('tenant_suspended');

    // Owner checkout STILL allowed while suspended (to reactivate)
    await request(app.getHttpServer())
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ plan_code: 'growth', billing_period: 'month' })
      .expect(201);

    // Successful Stripe payment webhook restores active + generates sequential GST invoice PDF
    const paidEvt = JSON.stringify({
      id: 'evt_stripe_paid_1',
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_test_1',
          payment_intent: 'pi_test_1',
          amount_paid: 99900,
          currency: 'inr',
          metadata: {
            tenant_id: SEED_IDS.tenants.mobileShop,
            plan_code: 'growth',
            billing_period: 'month',
          },
        },
      },
    });
    await request(app.getHttpServer())
      .post('/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('stripe-signature', signStripe(paidEvt, stripeSecret))
      .send(paidEvt)
      .expect(200);

    // Tenant write immediately restored
    await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Restored Customer', phone: '+919888800002' })
      .expect(201);

    // Sequential GST invoice + PDF downloadable
    const invList = await request(app.getHttpServer())
      .get('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(invList.body.items.length).toBeGreaterThanOrEqual(1);
    const inv = invList.body.items[0] as { id: string; number: string; tax_minor: number };
    expect(inv.number).toMatch(/^CD-FY\d{2}-\d{2}-\d{4}$/);
    expect(inv.tax_minor).toBeGreaterThan(0);

    const pdfRes = await request(app.getHttpServer())
      .get(`/api/v1/billing/invoices/${inv.id}/pdf`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.toString('utf8')).toContain('%PDF-1.4');
  });
});
