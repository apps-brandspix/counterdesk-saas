import argon2 from 'argon2';
import { describe, expect, it, vi } from 'vitest';
import { AdminOpsService } from '../src/admin/admin-ops.service.js';
import { MasterAuthGuard } from '../src/auth/guards/master-auth.guard.js';
import { MasterAuthService } from '../src/auth/master-auth.service.js';
import { COLLECTIONS, type PlatformUserDoc } from '../src/db/collections.js';

function createFakeDb(initialUser: PlatformUserDoc, initialGlobalOtp = true) {
  const users = new Map<string, PlatformUserDoc>([[initialUser._id, { ...initialUser }]]);
  const settings = new Map<string, Record<string, unknown>>([
    ['security', { _id: 'security', master_otp_required: initialGlobalOtp }],
  ]);

  return {
    users,
    settings,
    db: {
      collection(name: string) {
        if (name === COLLECTIONS.PLATFORM_USERS) {
          return {
            async findOne(filter: { _id?: string; email?: string; is_active?: boolean; totp_enabled?: boolean }) {
              for (const u of users.values()) {
                if (filter._id !== undefined && u._id !== filter._id) continue;
                if (filter.email !== undefined && u.email !== filter.email) continue;
                if (filter.is_active !== undefined && u.is_active !== filter.is_active) continue;
                if (filter.totp_enabled !== undefined && u.totp_enabled !== filter.totp_enabled) continue;
                return { ...u };
              }
              return null;
            },
            async updateOne(filter: { _id: string }, update: { $set?: Record<string, unknown> }) {
              const target = users.get(filter._id);
              if (target && update.$set) {
                Object.assign(target, update.$set);
              }
              return { modifiedCount: target ? 1 : 0 };
            },
            async findOneAndUpdate(
              filter: { _id: string },
              update: { $set?: Record<string, unknown> },
            ) {
              const target = users.get(filter._id);
              if (!target) return null;
              if (update.$set) Object.assign(target, update.$set);
              return { ...target };
            },
          };
        }
        if (name === COLLECTIONS.PLATFORM_SETTINGS) {
          return {
            async findOne(filter: { _id: string }) {
              return settings.get(filter._id) ?? null;
            },
            async updateOne(filter: { _id: string }, update: { $set?: Record<string, unknown> }) {
              const cur = settings.get(filter._id) ?? { _id: filter._id };
              if (update.$set) Object.assign(cur, update.$set);
              settings.set(filter._id, cur);
              return { modifiedCount: 1 };
            },
          };
        }
        return {};
      },
    },
  };
}

describe('Master OTP ON/OFF policy', () => {
  it('skips Step-2 TOTP on login, refresh, and guard when user mfa_required=false or global master_otp_required=false', async () => {
    const hash = await argon2.hash('SuperSecret1234', { type: argon2.argon2id });
    const baseUser: PlatformUserDoc = {
      _id: 'admin-1',
      email: 'admin@servicecard.app',
      name: 'Boss',
      role: 'super_admin',
      password_hash: hash,
      totp_secret: null,
      totp_enabled: false,
      mfa_required: true,
      failed_attempts: 0,
      locked_until: null,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const fake = createFakeDb(baseUser, true);
    const tokenService = {
      signMasterAccessToken: vi.fn().mockResolvedValue('master-access-jwt'),
      signMasterMfaPendingToken: vi.fn().mockResolvedValue('master-pending-jwt'),
      issueRefreshToken: vi.fn().mockResolvedValue({ rawToken: 'master-refresh-raw' }),
      rotateRefreshToken: vi.fn().mockResolvedValue({ subjectId: 'admin-1', newRawToken: 'master-refresh-next' }),
      verifyMasterAccessToken: vi.fn().mockResolvedValue({ sub: 'admin-1', role: 'super_admin' }),
      revokeAllForSubject: vi.fn().mockResolvedValue(undefined),
    };
    const auditService = { record: vi.fn().mockResolvedValue(undefined) };

    const authSvc = new MasterAuthService(fake.db as never, tokenService as never, auditService as never);
    const opsSvc = new AdminOpsService(fake.db as never, auditService as never, tokenService as never);
    const guard = new MasterAuthGuard(tokenService as never, fake.db as never);

    // 1. OTP ON by default -> login prompts TOTP enrollment
    const first = await authSvc.login({ email: 'admin@servicecard.app', password: 'SuperSecret1234' });
    expect(first.mfa_required).toBe(true);
    expect(first.mfa_setup_required).toBe(true);

    // 2. Turn OTP OFF for this user -> login issues full session immediately
    await opsSvc.updatePlatformUser(
      { userId: 'admin-1', role: 'super_admin', email: 'admin@servicecard.app' },
      'admin-1',
      { mfa_required: false },
    );
    const unlocked = await authSvc.login({ email: 'admin@servicecard.app', password: 'SuperSecret1234' });
    expect(unlocked.mfa_required).toBe(false);
    expect(unlocked.access_token).toBe('master-access-jwt');
    expect(unlocked.refresh_token).toBe('master-refresh-raw');

    // 3. Refresh & MasterAuthGuard allow session when effective OTP is OFF
    const refreshed = await authSvc.refresh('master-refresh-raw');
    expect(refreshed.access_token).toBe('master-access-jwt');

    const req = { headers: { authorization: 'Bearer master-access-jwt' } } as Record<string, unknown>;
    const allowed = await guard.canActivate({
      switchToHttp: () => ({ getRequest: () => req }),
    } as never);
    expect(allowed).toBe(true);

    // 4. Re-enable per-user OTP, then turn OFF global Master OTP switch -> still skips Step 2
    await opsSvc.updatePlatformUser(
      { userId: 'admin-1', role: 'super_admin', email: 'admin@servicecard.app' },
      'admin-1',
      { mfa_required: true },
    );
    await opsSvc.updateSecuritySettings(
      { userId: 'admin-1', role: 'super_admin', email: 'admin@servicecard.app' },
      false,
    );
    const globalOff = await authSvc.login({ email: 'admin@servicecard.app', password: 'SuperSecret1234' });
    expect(globalOff.mfa_required).toBe(false);
    expect(globalOff.access_token).toBe('master-access-jwt');
  });
});
