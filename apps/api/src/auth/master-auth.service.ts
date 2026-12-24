import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import argon2 from 'argon2';
import type { Db } from 'mongodb';
import { PLATFORM_PERMISSIONS } from '@counterdesk/contracts/permissions';
import {
  COLLECTIONS,
  type PlatformAppearanceDoc,
  type PlatformSecurityDoc,
  type PlatformUserDoc,
} from '../db/collections.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import {
  buildTotpUri,
  generateTotpSecret,
  sha256Hex,
  verifyTotpCode,
} from '../common/crypto/crypto.utils.js';
import { AuditService } from '../common/audit/audit.service.js';
import { TokenService } from './token.service.js';
import type { MasterAuthContext } from './guards/master-auth.guard.js';

const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizeRecoveryCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += RECOVERY_ALPHABET[(bytes[j] ?? 0) % RECOVERY_ALPHABET.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

@Injectable()
export class MasterAuthService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async isOtpRequiredForUser(user: PlatformUserDoc): Promise<boolean> {
    const security = await this.db
      .collection<PlatformSecurityDoc>(COLLECTIONS.PLATFORM_SETTINGS)
      .findOne({ _id: 'security' });
    return (security?.master_otp_required ?? true) && (user.mfa_required ?? true);
  }

  private async issueFullSession(user: PlatformUserDoc, ip?: string) {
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
      ip: ip ?? null,
    });

    return { access_token, refresh_token: refresh.rawToken };
  }

  private async consumeRecoveryCode(user: PlatformUserDoc, rawCode: string): Promise<boolean> {
    const normalized = normalizeRecoveryCode(rawCode);
    if (normalized.length < 8) {
      return false;
    }
    const targetHash = sha256Hex(normalized);
    const res = await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .updateOne(
        { _id: user._id, is_active: true, mfa_recovery_hashes: targetHash },
        { $pull: { mfa_recovery_hashes: targetHash }, $set: { updated_at: new Date() } },
      );
    if (res.modifiedCount > 0) {
      await this.audit.record({
        actorType: 'platform_user',
        actorId: user._id,
        action: 'master.mfa_recovery_used',
        targetType: 'platform_user',
        targetId: user._id,
      });
      return true;
    }
    return false;
  }

  async login(params: {
    email: string;
    password: string;
    totp_code?: string;
    recovery_code?: string;
    ip?: string;
  }) {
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

    await col.updateOne(
      { _id: user._id },
      { $set: { failed_attempts: 0, locked_until: null, updated_at: now } },
    );

    const otpRequired = await this.isOtpRequiredForUser(user);
    if (!otpRequired) {
      const session = await this.issueFullSession(user, params.ip);
      return { mfa_required: false, mfa_setup_required: false, ...session };
    }

    if (!user.totp_enabled) {
      const pendingToken = await this.tokens.signMasterMfaPendingToken({
        sub: user._id,
        role: user.role,
        email: user.email,
      });
      return {
        mfa_required: true,
        mfa_setup_required: true,
        access_token: pendingToken,
        refresh_token: null,
      };
    }

    const providedTotp = params.totp_code?.trim();
    const providedRecovery = params.recovery_code?.trim();

    if (providedTotp) {
      if (!user.totp_secret || !verifyTotpCode(user.totp_secret, providedTotp)) {
        throw new UnauthorizedException({
          code: 'invalid_totp',
          message: 'Invalid TOTP code',
        });
      }
      const session = await this.issueFullSession(user, params.ip);
      return { mfa_required: false, mfa_setup_required: false, ...session };
    }

    if (providedRecovery) {
      const ok = await this.consumeRecoveryCode(user, providedRecovery);
      if (!ok) {
        throw new UnauthorizedException({
          code: 'invalid_totp',
          message: 'Invalid recovery code',
        });
      }
      const session = await this.issueFullSession(user, params.ip);
      return { mfa_required: false, mfa_setup_required: false, ...session };
    }

    const pendingToken = await this.tokens.signMasterMfaPendingToken({
      sub: user._id,
      role: user.role,
      email: user.email,
    });
    return {
      mfa_required: true,
      mfa_setup_required: false,
      access_token: pendingToken,
      refresh_token: null,
    };
  }

  async setupMfa(auth: MasterAuthContext) {
    const col = this.db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS);
    const user = await col.findOne({ _id: auth.userId, is_active: true });
    if (!user) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Platform account not found',
      });
    }
    if (user.totp_enabled) {
      throw new ForbiddenException({
        code: 'mfa_already_enabled',
        message: 'TOTP MFA is already enabled for this account',
      });
    }
    const secret = generateTotpSecret();
    await col.updateOne(
      { _id: auth.userId },
      { $set: { totp_secret: secret, updated_at: new Date() } },
    );
    return {
      secret,
      otpauth_uri: buildTotpUri(auth.email, 'ServiceCard Master', secret),
    };
  }

  async verifyMfa(
    auth: MasterAuthContext,
    params: { code?: string; recovery_code?: string },
    ip?: string,
  ) {
    const col = this.db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS);
    const user = await col.findOne({ _id: auth.userId, is_active: true });
    if (!user) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Platform account not found',
      });
    }

    if (!user.totp_enabled) {
      if (!params.code || !user.totp_secret || !verifyTotpCode(user.totp_secret, params.code)) {
        throw new UnauthorizedException({ code: 'invalid_totp', message: 'Invalid TOTP code' });
      }
      const recoveryCodes = generateRecoveryCodes(8);
      const recoveryHashes = recoveryCodes.map((c) => sha256Hex(normalizeRecoveryCode(c)));
      await col.updateOne(
        { _id: user._id },
        {
          $set: {
            totp_enabled: true,
            mfa_recovery_hashes: recoveryHashes,
            updated_at: new Date(),
          },
        },
      );
      await this.audit.record({
        actorType: 'platform_user',
        actorId: user._id,
        action: 'master.mfa_enabled',
        targetType: 'platform_user',
        targetId: user._id,
        ip: ip ?? null,
      });
      const session = await this.issueFullSession(user, ip);
      return { ...session, recovery_codes: recoveryCodes };
    }

    if (params.code) {
      if (!user.totp_secret || !verifyTotpCode(user.totp_secret, params.code)) {
        throw new UnauthorizedException({ code: 'invalid_totp', message: 'Invalid TOTP code' });
      }
      return this.issueFullSession(user, ip);
    }

    if (params.recovery_code) {
      const ok = await this.consumeRecoveryCode(user, params.recovery_code);
      if (!ok) {
        throw new UnauthorizedException({ code: 'invalid_totp', message: 'Invalid recovery code' });
      }
      return this.issueFullSession(user, ip);
    }

    throw new BadRequestException({
      code: 'validation_failed',
      message: 'Provide a 6-digit TOTP code or a recovery code',
    });
  }

  async changePassword(
    auth: MasterAuthContext,
    body: { current_password: string; new_password: string },
    ip?: string,
  ) {
    const col = this.db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS);
    const user = await col.findOne({ _id: auth.userId, is_active: true });
    if (!user) {
      throw new UnauthorizedException({ code: 'unauthorized', message: 'Account not found' });
    }
    const valid = await argon2.verify(user.password_hash, body.current_password);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Current password is incorrect',
      });
    }
    const nextHash = await argon2.hash(body.new_password, { type: argon2.argon2id });
    await col.updateOne(
      { _id: user._id },
      { $set: { password_hash: nextHash, updated_at: new Date() } },
    );
    await this.tokens.revokeAllForSubject('master', user._id);
    await this.audit.record({
      actorType: 'platform_user',
      actorId: user._id,
      action: 'master.password_changed',
      targetType: 'platform_user',
      targetId: user._id,
      ip: ip ?? null,
    });
    return { ok: true };
  }

  async refresh(refreshToken: string) {
    const rotated = await this.tokens.rotateRefreshToken('master', refreshToken);
    const user = await this.db
      .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
      .findOne({ _id: rotated.subjectId, is_active: true });
    if (!user) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Platform account inactive or not found',
      });
    }
    const otpRequired = await this.isOtpRequiredForUser(user);
    if (otpRequired && !user.totp_enabled) {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Platform account MFA not configured',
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
    const [user, appearance, security] = await Promise.all([
      this.db
        .collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS)
        .findOne({ _id: auth.userId }),
      this.db
        .collection<PlatformAppearanceDoc>(COLLECTIONS.PLATFORM_SETTINGS)
        .findOne({ _id: 'appearance' }),
      this.db
        .collection<PlatformSecurityDoc>(COLLECTIONS.PLATFORM_SETTINGS)
        .findOne({ _id: 'security' }),
    ]);
    return {
      id: auth.userId,
      email: auth.email,
      name: user?.name ?? auth.email,
      role: auth.role,
      totp_enabled: user?.totp_enabled ?? false,
      mfa_required: user?.mfa_required ?? true,
      appearance: {
        theme_key: appearance?.theme_key ?? 'royal_navy',
      },
      security: {
        master_otp_required: security?.master_otp_required ?? true,
      },
      platform_user: {
        id: auth.userId,
        email: auth.email,
        name: user?.name ?? auth.email,
        role: auth.role,
        mfa_enabled: user?.totp_enabled ?? false,
        mfa_required: user?.mfa_required ?? true,
        last_login_at: null,
      },
      permissions: PLATFORM_PERMISSIONS[auth.role],
    };
  }
}
