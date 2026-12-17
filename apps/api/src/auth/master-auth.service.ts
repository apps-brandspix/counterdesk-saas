import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import argon2 from 'argon2';
import type { Db } from 'mongodb';
import { PLATFORM_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { COLLECTIONS, type PlatformUserDoc } from '../db/collections.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import {
  buildTotpUri,
  generateTotpSecret,
  verifyTotpCode,
} from '../common/crypto/crypto.utils.js';
import { AuditService } from '../common/audit/audit.service.js';
import { TokenService } from './token.service.js';
import type { MasterAuthContext } from './guards/master-auth.guard.js';

const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

@Injectable()
export class MasterAuthService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async login(params: { email: string; password: string; totp_code?: string; ip?: string }) {
    const email = params.email.trim().toLowerCase();
    const col = this.db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS);
    const user = await col.findOne({ email, is_active: true });

    if (!user) {
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid email or password',
      });
    }

    const now = new Date();
    if (user.locked_until && user.locked_until > now) {
      throw new UnauthorizedException({
        code: 'account_locked',
        message: 'Account temporarily locked due to failed attempts',
      });
    }

    const valid = await argon2.verify(user.password_hash, params.password);
    if (!valid) {
      const nextFailures = user.failed_attempts + 1;
      const lockedUntil = nextFailures >= MAX_FAILURES ? new Date(now.getTime() + LOCKOUT_MS) : null;
      await col.updateOne(
        { _id: user._id },
        { $set: { failed_attempts: nextFailures, locked_until: lockedUntil, updated_at: now } },
      );
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid email or password',
      });
    }

    if (user.totp_enabled && user.totp_secret) {
      if (!params.totp_code || !verifyTotpCode(user.totp_secret, params.totp_code)) {
        throw new UnauthorizedException({
          code: 'mfa_required',
          message: 'Valid TOTP code is required',
        });
      }
    }

    await col.updateOne(
      { _id: user._id },
      { $set: { failed_attempts: 0, locked_until: null, updated_at: now } },
    );

    const [access_token, refresh] = await Promise.all([
      this.tokens.signMasterAccessToken({ sub: user._id, role: user.role }),
      this.tokens.issueRefreshToken({ subjectType: 'master', subjectId: user._id, tenantId: null }),
    ]);

    await this.audit.record({
      actorType: 'platform_user',
      actorId: user._id,
      action: 'master.login',
      targetType: 'platform_user',
      targetId: user._id,
      ip: params.ip ?? null,
    });

    return { access_token, refresh_token: refresh.rawToken };
  }

  async setupMfa(auth: MasterAuthContext) {
    const secret = generateTotpSecret();
    await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .updateOne({ _id: auth.userId }, { $set: { totp_secret: secret, updated_at: new Date() } });
    return {
      secret,
      otpauth_uri: buildTotpUri(auth.email, 'CounterDesk Master', secret),
    };
  }

  async verifyMfa(auth: MasterAuthContext, code: string) {
    const col = this.db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS);
    const user = await col.findOne({ _id: auth.userId, is_active: true });
    if (!user?.totp_secret || !verifyTotpCode(user.totp_secret, code)) {
      throw new UnauthorizedException({ code: 'invalid_totp', message: 'Invalid TOTP code' });
    }
    await col.updateOne(
      { _id: user._id },
      { $set: { totp_enabled: true, updated_at: new Date() } },
    );
    await this.audit.record({
      actorType: 'platform_user',
      actorId: user._id,
      action: 'master.mfa_enabled',
      targetType: 'platform_user',
      targetId: user._id,
    });
    const [access_token, refresh] = await Promise.all([
      this.tokens.signMasterAccessToken({ sub: user._id, role: user.role }),
      this.tokens.issueRefreshToken({ subjectType: 'master', subjectId: user._id, tenantId: null }),
    ]);
    return { access_token, refresh_token: refresh.rawToken };
  }

  async refresh(refreshToken: string) {
    const rotated = await this.tokens.rotateRefreshToken('master', refreshToken);
    const user = await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .findOne({ _id: rotated.subjectId, is_active: true });
    if (!user) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Platform account inactive',
      });
    }
    const access_token = await this.tokens.signMasterAccessToken({
      sub: user._id,
      role: user.role,
    });
    return { access_token, refresh_token: rotated.newRawToken };
  }

  async logout(auth: MasterAuthContext, refreshToken?: string, ip?: string) {
    if (refreshToken) {
      await this.tokens.revokeRefreshToken('master', refreshToken);
    }
    await this.audit.record({
      actorType: 'platform_user',
      actorId: auth.userId,
      action: 'master.logout',
      targetType: 'platform_user',
      targetId: auth.userId,
      ip: ip ?? null,
    });
    return { ok: true };
  }

  async getMe(auth: MasterAuthContext) {
    const user = await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .findOne({ _id: auth.userId });
    return {
      id: auth.userId,
      email: auth.email,
      name: user?.name ?? auth.email,
      role: auth.role,
      totp_enabled: user?.totp_enabled ?? false,
      platform_user: {
        id: auth.userId,
        email: auth.email,
        name: user?.name ?? auth.email,
        role: auth.role,
        mfa_enabled: user?.totp_enabled ?? false,
        last_login_at: null,
      },
      permissions: PLATFORM_PERMISSIONS[auth.role],
    };
  }
}
