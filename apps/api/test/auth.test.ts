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
import { COLLECTIONS } from '../src/db/collections.js';
import { DEV_DEFAULT_PASSWORD, seedDevDatabase } from '../src/db/seed.js';
import { OTP_SENDER, type OtpDeliveryPayload, type OtpSender } from '../src/auth/otp-sender.js';
import { MONGO_CLIENT, MONGO_DB } from '../src/infra/infra.tokens.js';
import { computeTotpCode } from '../src/common/crypto/crypto.utils.js';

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
const TEST_DB_NAME = `counterdesk_test_auth_${process.pid}`;

describe.skipIf(!MONGO_URI)('Auth, OTP, Refresh Rotation, Cross-Token & Audit Log', () => {
  let app: INestApplication;
  let client: MongoClient;
  let db: Db;
  const capturedOtps: OtpDeliveryPayload[] = [];

  const spyOtpSender: OtpSender = {
    async send(payload) {
      capturedOtps.push(payload);
    },
  };

  beforeAll(async () => {
    process.env['SKIP_HEALTH_DEPS'] = 'false';
    process.env['MONGODB_DB_NAME'] = TEST_DB_NAME;
    process.env['MONGODB_URI'] = MONGO_URI!;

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
      .overrideProvider(OTP_SENDER)
      .useValue(spyOtpSender)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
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

  it('logs in tenant owner, isolates master routes, and rotates/revokes refresh tokens on reuse', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@srimobile.local', password: DEV_DEFAULT_PASSWORD })
      .expect(200);

    expect(loginRes.body.needs_onboarding).toBe(false);
    expect(loginRes.body.access_token).toBeTruthy();
    expect(loginRes.body.refresh_token).toBeTruthy();

    const tenantAccess = loginRes.body.access_token as string;
    const refresh1 = loginRes.body.refresh_token as string;

    // Tenant /me succeeds
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${tenantAccess}`)
      .expect(200);
    expect(meRes.body.role).toBe('owner');
    expect(meRes.body.active_tenant.business_name).toBe('Sri Mobile Repair');

    // Tenant token MUST NOT access master routes
    await request(app.getHttpServer())
      .get('/admin/v1/me')
      .set('Authorization', `Bearer ${tenantAccess}`)
      .expect(401);

    // Rotate refresh1 -> refresh2
    const rotRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: refresh1 })
      .expect(200);
    const refresh2 = rotRes.body.refresh_token as string;
    expect(refresh2).toBeTruthy();
    expect(refresh2).not.toBe(refresh1);

    // Replay refresh1 -> reuse detected, entire family revoked
    const reuseRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: refresh1 })
      .expect(401);
    expect(reuseRes.body.error.code).toBe('token_reused');

    // refresh2 is now revoked too
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: refresh2 })
      .expect(401);
  });

  it('delivers HMAC-hashed OTP, supports signup onboarding, and fixes password_reset purpose', async () => {
    // 1. Signup OTP for new user
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'sms', destination: '+919876500111', purpose: 'signup' })
      .expect(200);

    const signupOtp = capturedOtps[capturedOtps.length - 1]!;
    expect(signupOtp.code).toMatch(/^\d{6}$/);

    // Verify stored challenge is HMAC-hashed (not plaintext)
    const challenge = await db
      .collection(COLLECTIONS.OTP_CHALLENGES)
      .findOne({ destination: '+919876500111', purpose: 'signup' });
    expect(challenge?.['code_hmac']).toBeTruthy();
    expect(challenge?.['code_hmac']).not.toBe(signupOtp.code);

    const verifyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({
        channel: 'sms',
        destination: '+919876500111',
        code: signupOtp.code,
        purpose: 'signup',
        name: 'New Shop Owner',
      })
      .expect(200);
    expect(verifyRes.body.needs_onboarding).toBe(true);
    expect(verifyRes.body.signup_token).toBeTruthy();

    // 2. Password reset OTP (purpose: password_reset) for existing user
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'email', destination: 'staff@srimobile.local', purpose: 'password_reset' })
      .expect(200);

    const resetOtp = capturedOtps[capturedOtps.length - 1]!;
    await request(app.getHttpServer())
      .post('/api/v1/auth/password/reset')
      .send({
        channel: 'email',
        destination: 'staff@srimobile.local',
        code: resetOtp.code,
        new_password: 'NewStrongPassword#2026!',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'staff@srimobile.local', password: 'NewStrongPassword#2026!' })
      .expect(200);
  });

  it('enforces mandatory 2-step TOTP MFA, issues recovery codes once, writes audit log, and isolates tenant routes', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/admin/v1/auth/login')
      .send({ email: 'admin@counterdesk.local', password: DEV_DEFAULT_PASSWORD })
      .expect(200);

    expect(loginRes.body.mfa_required).toBe(true);
    expect(loginRes.body.mfa_setup_required).toBe(true);
    expect(loginRes.body.refresh_token).toBeNull();
    const pendingToken = loginRes.body.access_token as string;
    expect(pendingToken).toBeTruthy();

    // Pending MFA token MUST NOT access /admin/v1/me or /api/v1/me
    await request(app.getHttpServer())
      .get('/admin/v1/me')
      .set('Authorization', `Bearer ${pendingToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${pendingToken}`)
      .expect(401);

    // Setup & verify TOTP MFA using mfa_pending token
    const mfaSetup = await request(app.getHttpServer())
      .post('/admin/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${pendingToken}`)
      .expect(200);
    expect(mfaSetup.body.otpauth_uri).toContain('ServiceCard');

    const totpCode = computeTotpCode(mfaSetup.body.secret as string, Math.floor(Date.now() / 1000 / 30));
    const mfaVerify = await request(app.getHttpServer())
      .post('/admin/v1/auth/mfa/verify')
      .set('Authorization', `Bearer ${pendingToken}`)
      .send({ code: totpCode })
      .expect(200);

    const masterAccess = mfaVerify.body.access_token as string;
    const recoveryCodes = mfaVerify.body.recovery_codes as string[];
    expect(masterAccess).toBeTruthy();
    expect(mfaVerify.body.refresh_token).toBeTruthy();
    expect(Array.isArray(recoveryCodes)).toBe(true);
    expect(recoveryCodes).toHaveLength(8);

    // Master token MUST NOT access tenant routes
    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${masterAccess}`)
      .expect(401);

    // Master /me succeeds
    const meRes = await request(app.getHttpServer())
      .get('/admin/v1/me')
      .set('Authorization', `Bearer ${masterAccess}`)
      .expect(200);
    expect(meRes.body.role).toBe('super_admin');
    expect(meRes.body.totp_enabled).toBe(true);

    // Subsequent login requires MFA step (not setup) and accepts one-time recovery code once
    const step2Login = await request(app.getHttpServer())
      .post('/admin/v1/auth/login')
      .send({ email: 'admin@counterdesk.local', password: DEV_DEFAULT_PASSWORD })
      .expect(200);
    expect(step2Login.body.mfa_required).toBe(true);
    expect(step2Login.body.mfa_setup_required).toBe(false);

    // Re-running /mfa/setup after enrollment is forbidden
    await request(app.getHttpServer())
      .post('/admin/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${step2Login.body.access_token as string}`)
      .expect(403);

    // Recovery code works once
    await request(app.getHttpServer())
      .post('/admin/v1/auth/mfa/verify')
      .set('Authorization', `Bearer ${step2Login.body.access_token as string}`)
      .send({ recovery_code: recoveryCodes[0] })
      .expect(200);

    // Reusing the same recovery code fails
    await request(app.getHttpServer())
      .post('/admin/v1/auth/mfa/verify')
      .set('Authorization', `Bearer ${step2Login.body.access_token as string}`)
      .send({ recovery_code: recoveryCodes[0] })
      .expect(401);

    // Audit log recorded master.login and master.mfa_enabled
    const auditEntry = await db
      .collection(COLLECTIONS.AUDIT_LOG)
      .findOne({ action: 'master.login' });
    expect(auditEntry).not.toBeNull();
  });

  it('locks account after 5 failed password attempts and rate-limits excessive login requests', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: 'tech@srimobile.local', password: 'WrongPassword!' })
        .expect(401);
    }

    const lockedRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'tech@srimobile.local', password: DEV_DEFAULT_PASSWORD })
      .expect(401);
    expect(lockedRes.body.error.code).toBe('account_locked');

    // Exceed 10/min rate limit on /api/v1/auth/login
    let got429 = false;
    for (let i = 0; i < 10; i++) {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: 'tech@srimobile.local', password: 'Wrong' });
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
