import 'reflect-metadata';
import { Controller, Get, Inject, Post, UseGuards, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { MasterAuthGuard } from '../src/auth/guards/master-auth.guard.js';
import {
  MasterPermissionGuard,
  RequirePlatformPermission,
} from '../src/auth/guards/master-permission.guard.js';
import { TenantAuthGuard, type TenantRequest } from '../src/auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../src/auth/guards/tenant-permission.guard.js';
import { OTP_SENDER, type OtpChannel, type OtpSender } from '../src/auth/otp.service.js';
import { TenantAuthService } from '../src/auth/tenant-auth.service.js';
import {
  computeTotpCode,
  decryptAesGcm,
  encryptAesGcm,
  generateTotpSecret,
  normalizePhoneE164,
  verifyTotpCode,
} from '../src/common/crypto/crypto.utils.js';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter.js';
import { migrateUp } from '../src/db/migrator.js';
import { SEED_IDS, seedDatabase } from '../src/db/seed.js';
import { PG_POOL } from '../src/infra/infra.tokens.js';

@Controller('test-rbac')
class TestRbacController {
  @Get('billing-only')
  @UseGuards(TenantAuthGuard, TenantPermissionGuard)
  @RequireTenantPermission('billing.manage')
  billingOnly() {
    return { ok: true };
  }

  @Post('customer-write')
  @UseGuards(TenantAuthGuard, TenantPermissionGuard)
  @RequireTenantPermission('customers.create')
  customerWrite() {
    return { ok: true };
  }

  @Get('master-plans')
  @UseGuards(MasterAuthGuard, MasterPermissionGuard)
  @RequirePlatformPermission('plans.manage')
  masterPlans() {
    return { ok: true };
  }

  @Get('who')
  @UseGuards(TenantAuthGuard)
  who(@Inject(TenantAuthService) _auth: TenantAuthService, req?: TenantRequest) {
    return { role: req?.tenantAuth?.role };
  }
}

class MemoryOtpSender implements OtpSender {
  readonly sent = new Map<string, string>();
  async send(channel: OtpChannel, destination: string, code: string): Promise<void> {
    this.sent.set(`${channel}:${destination}`, code);
  }
}

describe('Phase 3 Crypto & TOTP Unit Tests', () => {
  it('encrypts and decrypts secrets with AES-256-GCM', () => {
    const key = 'unit-test-encryption-key-32-chars!!';
    const cipher = encryptAesGcm('JBSWY3DPEHPK3PXP', key);
    expect(cipher).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptAesGcm(cipher, key)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('generates and verifies RFC 6238 TOTP codes', () => {
    const secret = generateTotpSecret();
    const counter = Math.floor(Date.now() / 1000 / 30);
    const code = computeTotpCode(secret, counter);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(false);
  });

  it('normalizes 10-digit and 00-prefixed numbers to E.164', () => {
    expect(normalizePhoneE164('9876543210')).toBe('+919876543210');
    expect(normalizePhoneE164('0091 98765 43210')).toBe('+919876543210');
  });
});

const testDatabaseUrl = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
const runDbTests = process.env['RUN_DB_TESTS'] === 'true' && Boolean(testDatabaseUrl);

describe.skipIf(!runDbTests)('Phase 3 Auth, RBAC, MFA & Revocation Integration', () => {
  let app: INestApplication;
  let pool: Pool;
  let tenantAuthService: TenantAuthService;
  const otpSender = new MemoryOtpSender();
  const devPassword = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestRbacController],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(otpSender)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();

    pool = app.get<Pool>(PG_POOL);
    tenantAuthService = app.get(TenantAuthService);
    await migrateUp(pool);
    await seedDatabase(pool);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('enforces OTP login, single-use OTP consumption, and /api/v1/me', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'sms', destination: '9876543210', purpose: 'login' })
      .expect(200);

    const code = otpSender.sent.get('sms:+919876543210');
    expect(code).toMatch(/^\d{6}$/);

    const verifyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ channel: 'sms', destination: '+919876543210', code, purpose: 'login' })
      .expect(200);

    expect(verifyRes.body.access_token).toBeTruthy();
    expect(verifyRes.body.refresh_token).toBeTruthy();

    // OTP replay must fail
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ channel: 'sms', destination: '+919876543210', code, purpose: 'login' })
      .expect(401);

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${verifyRes.body.access_token}`)
      .expect(200);

    expect(meRes.body.role).toBe('owner');
    expect(meRes.body.preset.key).toBe('mobile_repair');
    expect(meRes.body.permissions['billing.manage']).toBe('all');
  });

  it('rotates refresh tokens and rejects reuse', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@citycare.local', password: devPassword })
      .expect(200);

    const firstRefresh = loginRes.body.refresh_token as string;
    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: firstRefresh })
      .expect(200);

    expect(rotated.body.refresh_token).not.toBe(firstRefresh);

    // Reusing first refresh token fails and revokes session
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: firstRefresh })
      .expect(401);
  });

  it('locks tenant user account for 15 minutes after 5 failed password attempts', async () => {
    for (let i = 0; i < 5; i += 1) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: 'manager@citycare.local', password: 'WrongPassword123!' })
        .expect(401);
    }

    const lockedRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'manager@citycare.local', password: devPassword })
      .expect(403);

    expect(lockedRes.body.error.code).toBe('account_locked');

    // Reset lock for subsequent tests
    await pool.query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
      [SEED_IDS.users.clinicManager],
    );
  });

  it('creates new tenant workspace on POST /api/v1/tenants', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .send({
        business_name: 'Glow Beauty Parlour',
        business_type_key: 'parlour',
        owner_name: 'Divya R',
        phone: '+919888877777',
        email: 'divya@glow.local',
      })
      .expect(201);

    expect(res.body.tenant.status).toBe('trial');
    expect(res.body.access_token).toBeTruthy();
  });

  it('enforces RBAC, immediate role update, immediate deactivation revocation, and suspended write blocks', async () => {
    const staffLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'staff@srimobile.local', password: devPassword })
      .expect(200);
    const staffToken = staffLogin.body.access_token as string;

    // Staff calling owner-only route gets 403
    await request(app.getHttpServer())
      .get('/test-rbac/billing-only')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    // Promote staff -> owner; EXISTING access token reflects new role on next request
    await tenantAuthService.updateMembershipRole({
      tenantId: SEED_IDS.tenants.mobileShop,
      targetUserId: SEED_IDS.users.mobileStaff,
      newRole: 'owner',
      actorUserId: SEED_IDS.users.mobileOwner,
    });

    await request(app.getHttpServer())
      .get('/test-rbac/billing-only')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    // Suspend tenant -> write rejected with 403 tenant_suspended, GET still allowed
    await pool.query("UPDATE tenants SET status = 'suspended' WHERE id = $1", [
      SEED_IDS.tenants.mobileShop,
    ]);
    await pool.query('UPDATE memberships SET permission_version = permission_version + 1 WHERE tenant_id = $1', [
      SEED_IDS.tenants.mobileShop,
    ]);
    // Clear cache via role update or direct query reset
    const staffMem = await pool.query<{ id: string }>(
      'SELECT id FROM memberships WHERE tenant_id = $1 AND user_id = $2',
      [SEED_IDS.tenants.mobileShop, SEED_IDS.users.mobileStaff],
    );
    await tenantAuthService.updateMembershipRole({
      tenantId: SEED_IDS.tenants.mobileShop,
      targetUserId: SEED_IDS.users.mobileStaff,
      newRole: 'owner',
      actorUserId: SEED_IDS.users.mobileOwner,
    });
    expect(staffMem.rows[0]?.id).toBeTruthy();

    const suspendedRes = await request(app.getHttpServer())
      .post('/test-rbac/customer-write')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    expect(suspendedRes.body.error.code).toBe('tenant_suspended');

    // Restore tenant status
    await pool.query("UPDATE tenants SET status = 'trial' WHERE id = $1", [
      SEED_IDS.tenants.mobileShop,
    ]);

    // Deactivate membership -> EXISTING access token immediately rejected with 401
    await tenantAuthService.deactivateMembership({
      tenantId: SEED_IDS.tenants.mobileShop,
      targetUserId: SEED_IDS.users.mobileStaff,
      actorUserId: SEED_IDS.users.mobileOwner,
    });

    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(401);

    // Reactivate & restore role for clean state
    await pool.query("UPDATE memberships SET status = 'active', role = 'staff' WHERE tenant_id = $1 AND user_id = $2", [
      SEED_IDS.tenants.mobileShop,
      SEED_IDS.users.mobileStaff,
    ]);
  });

  it('enforces Master TOTP MFA and strict realm isolation between Tenant and Master tokens', async () => {
    const tenantLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@srimobile.local', password: devPassword })
      .expect(200);
    const tenantToken = tenantLogin.body.access_token as string;

    // Tenant token cannot call Master API
    await request(app.getHttpServer())
      .get('/admin/v1/me')
      .set('Authorization', `Bearer ${tenantToken}`)
      .expect(401);

    // Master login without MFA setup returns pending MFA token
    const masterLogin = await request(app.getHttpServer())
      .post('/admin/v1/auth/login')
      .send({ email: 'admin@counterdesk.local', password: devPassword })
      .expect(200);
    expect(masterLogin.body.mfa_required).toBe(true);
    const pendingToken = masterLogin.body.access_token as string;

    // Pending MFA token cannot access /admin/v1/me
    await request(app.getHttpServer())
      .get('/admin/v1/me')
      .set('Authorization', `Bearer ${pendingToken}`)
      .expect(403);

    // Setup and verify TOTP MFA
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

    const fullMasterToken = verifyRes.body.access_token as string;

    // Master token works on /admin/v1/me and /test-rbac/master-plans
    await request(app.getHttpServer())
      .get('/admin/v1/me')
      .set('Authorization', `Bearer ${fullMasterToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/test-rbac/master-plans')
      .set('Authorization', `Bearer ${fullMasterToken}`)
      .expect(200);

    // Master token cannot call Tenant API
    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${fullMasterToken}`)
      .expect(401);
  });

  it('rate limits OTP requests at 10/min with 429 and Retry-After', async () => {
    // 10/min per IP + path; note 1 request already ran earlier in suite so run up to 11
    let hit429 = false;
    for (let i = 0; i < 12; i += 1) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .send({ channel: 'email', destination: 'rate@test.local', purpose: 'login' });
      if (res.status === 429) {
        hit429 = true;
        expect(res.headers['retry-after']).toBeTruthy();
        expect(res.body.error.code).toBe('rate_limited');
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
