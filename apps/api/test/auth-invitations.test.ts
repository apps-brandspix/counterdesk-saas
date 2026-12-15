import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { OTP_SENDER, type OtpChannel, type OtpSender } from '../src/auth/otp.service.js';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter.js';
import { migrateUp } from '../src/db/migrator.js';
import { seedDatabase } from '../src/db/seed.js';
import { PG_POOL } from '../src/infra/infra.tokens.js';

class MemoryOtpSender implements OtpSender {
  readonly sent = new Map<string, string>();
  async send(channel: OtpChannel, destination: string, code: string): Promise<void> {
    this.sent.set(`${channel}:${destination}`, code);
  }
}

const testDatabaseUrl = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
const runDbTests = process.env['RUN_DB_TESTS'] === 'true' && Boolean(testDatabaseUrl);

describe.skipIf(!runDbTests)('Workspace Creation, Employee Invitations & Password Recovery', () => {
  let app: INestApplication;
  let pool: Pool;
  const otpSender = new MemoryOtpSender();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(otpSender)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();

    pool = app.get<Pool>(PG_POOL);
    await migrateUp(pool);
    await seedDatabase(pool);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('supports idempotent workspace creation, single-use employee invitations, revocation, and OTP password reset', async () => {
    const uniq = Date.now();
    const idemKey = `signup-idem-${uniq}`;
    const ownerEmail = `new.owner.${uniq}@shop.local`;
    const ownerPhone = `+9196${String(uniq).slice(-8)}`;

    // 1. Idempotent workspace creation on POST /api/v1/tenants
    const payload = {
      business_name: 'Idem Repair Hub',
      business_type_key: 'mobile_repair',
      owner_name: 'Suresh Owner',
      email: ownerEmail,
      phone: ownerPhone,
      password: 'OwnerPass#2026!',
    };
    const create1 = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Idempotency-Key', idemKey)
      .send(payload)
      .expect(201);
    const create2 = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Idempotency-Key', idemKey)
      .send(payload)
      .expect(201);
    expect(create2.body.tenant.id).toBe(create1.body.tenant.id);

    const ownerToken = create1.body.access_token as string;

    // 2. Owner invites a Manager (status='invited', returns single-use invite_code)
    const mgrEmail = `mgr.${uniq}@shop.local`;
    const inviteRes = await request(app.getHttpServer())
      .post('/api/v1/team/invites')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Meera Manager', email: mgrEmail, role: 'manager' })
      .expect(201);

    expect(inviteRes.body.status).toBe('invited');
    expect(inviteRes.body.role).toBe('manager');
    expect(inviteRes.body.invite_code).toMatch(/^CD-/);

    // GET /api/v1/team never exposes invite_code or invite_token_hash
    const teamList = await request(app.getHttpServer())
      .get('/api/v1/team')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const pendingRow = (teamList.body.items as Array<Record<string, unknown>>).find(
      (m) => m.email === mgrEmail,
    );
    expect(pendingRow).toBeTruthy();
    expect(pendingRow?.['status']).toBe('invited');
    expect(pendingRow?.['invite_code']).toBeUndefined();
    expect(pendingRow?.['invite_token_hash']).toBeUndefined();

    // Uninvited OTP on employee portal never auto-creates an owner account
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'email', destination: `stranger.${uniq}@shop.local`, purpose: 'login' })
      .expect(200);
    const strangerCode = otpSender.sent.get(`email:stranger.${uniq}@shop.local`);
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({
        channel: 'email',
        destination: `stranger.${uniq}@shop.local`,
        code: strangerCode,
        purpose: 'login',
        portal: 'employee',
      })
      .expect(401);

    // Preview invitation returns masked info + approved role
    const previewRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/preview')
      .send({ invite_code: inviteRes.body.invite_code })
      .expect(200);
    expect(previewRes.body.role).toBe('manager');
    expect(previewRes.body.tenant_name).toBe('Idem Repair Hub');

    // Wrong email on accept is rejected with 403
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        invite_code: inviteRes.body.invite_code,
        name: 'Wrong Person',
        email: `other.${uniq}@shop.local`,
        password: 'MgrPass#2026!',
      })
      .expect(403);

    // Valid accept activates membership with approved role and burns invite code (single-use)
    const acceptRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        invite_code: inviteRes.body.invite_code,
        name: 'Meera Manager',
        email: mgrEmail,
        password: 'MgrPass#2026!',
      })
      .expect(200);
    expect(acceptRes.body.role).toBe('manager');
    expect(acceptRes.body.access_token).toBeTruthy();

    // Replay of used invite code fails
    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        invite_code: inviteRes.body.invite_code,
        name: 'Meera Manager',
        email: mgrEmail,
        password: 'MgrPass#2026!',
      })
      .expect(400);

    // Employee cannot sign in on owner portal
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: mgrEmail, password: 'MgrPass#2026!', portal: 'owner' })
      .expect(403);

    // Employee logs in on employee portal cleanly
    const empLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: mgrEmail, password: 'MgrPass#2026!', portal: 'employee' })
      .expect(200);
    expect(empLogin.body.memberships[0].role).toBe('manager');

    // 3. Revoke unused invitation
    const staffInvite = await request(app.getHttpServer())
      .post('/api/v1/team/invites')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Revoked Staff', email: `revoked.${uniq}@shop.local`, role: 'staff' })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/team/invites/${staffInvite.body.membership_id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/preview')
      .send({ invite_code: staffInvite.body.invite_code })
      .expect(400);

    // 4. OTP password reset flow
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'email', destination: mgrEmail, purpose: 'password_reset' })
      .expect(200);
    const resetCode = otpSender.sent.get(`email:${mgrEmail}`);
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/reset')
      .send({
        channel: 'email',
        destination: mgrEmail,
        code: resetCode,
        new_password: 'MgrNewPass#2026!',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: mgrEmail, password: 'MgrNewPass#2026!', portal: 'employee' })
      .expect(200);
  });
});
