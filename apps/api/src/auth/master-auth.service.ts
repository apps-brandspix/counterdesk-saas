import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import argon2 from 'argon2';
import type { Pool } from 'pg';
import { PLATFORM_PERMISSIONS, type PlatformRole } from '@counterdesk/contracts/permissions';
import { AuditService } from '../common/audit/audit.service.js';
import {
  buildTotpUri,
  decryptAesGcm,
  encryptAesGcm,
  generateOpaqueToken,
  generateTotpSecret,
  sha256Hex,
  verifyTotpCode,
} from '../common/crypto/crypto.utils.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import type { AppEnv } from '../config/env.schema.js';
import { PG_POOL } from '../infra/infra.tokens.js';
import { SessionCacheService } from './session-cache.service.js';
import { TokenService } from './token.service.js';
import type { MasterAuthContext } from './guards/master-auth.guard.js';

@Injectable()
export class MasterAuthService {
  private readonly encryptionKey: string;

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(ConfigService) config: ConfigService<AppEnv, true>,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(SessionCacheService) private readonly sessions: SessionCacheService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {
    this.encryptionKey =
      config.get('CLINIC_ENCRYPTION_KEY', { infer: true }) ??
      config.get('JWT_MASTER_SECRET', { infer: true });
  }

  async login(params: {
    email: string;
    password: string;
    totpCode?: string;
    ip?: string | null;
    userAgent?: string | null;
  }) {
    const emailNorm = params.email.trim().toLowerCase();
    const { rows } = await this.pool.query<{
      id: string;
      email: string;
      name: string;
      password_hash: string;
      role: PlatformRole;
      totp_secret_enc: string | null;
      mfa_enabled: boolean;
      status: string;
      failed_login_attempts: number;
      locked_until: Date | null;
    }>(
      `SELECT id, email, name, password_hash, role, totp_secret_enc, mfa_enabled, status,
              failed_login_attempts, locked_until
         FROM platform_users
        WHERE lower(email) = $1 AND deleted_at IS NULL`,
      [emailNorm],
    );

    const staff = rows[0];
    if (!staff) {
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid email or password',
      });
    }

    if (staff.locked_until && staff.locked_until.getTime() > Date.now()) {
      throw new ForbiddenException({
        code: 'account_locked',
        message: 'Platform account temporarily locked due to repeated failures',
      });
    }

    if (staff.status !== 'active') {
      throw new ForbiddenException({
        code: 'account_disabled',
        message: 'Platform account is disabled',
      });
    }

    const passwordValid = await argon2.verify(staff.password_hash, params.password);
    if (!passwordValid) {
      const nextAttempts = staff.failed_login_attempts + 1;
      const shouldLock = nextAttempts >= 5;
      await this.pool.query(
        `UPDATE platform_users
            SET failed_login_attempts = $1,
                locked_until = CASE WHEN $2 THEN now() + interval '15 minutes' ELSE locked_until END
          WHERE id = $3`,
        [nextAttempts, shouldLock, staff.id],
      );
      await this.audit.record({
        actorType: 'platform_user',
        actorId: staff.id,
        action: shouldLock ? 'platform_auth.locked' : 'platform_auth.login_failed',
        targetType: 'platform_user',
        targetId: staff.id,
        ip: params.ip,
      });
      throw new UnauthorizedException({
        code: 'invalid_credentials',
        message: 'Invalid email or password',
      });
    }

    await this.pool.query(
      'UPDATE platform_users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
      [staff.id],
    );

    // If MFA is already enabled and valid TOTP supplied inline, issue full session
    let mfaVerified = false;
    if (staff.mfa_enabled && staff.totp_secret_enc) {
      if (params.totpCode) {
        const secret = decryptAesGcm(staff.totp_secret_enc, this.encryptionKey);
        if (!verifyTotpCode(secret, params.totpCode)) {
          throw new UnauthorizedException({
            code: 'mfa_invalid',
            message: 'Invalid TOTP authenticator code',
          });
        }
        mfaVerified = true;
      }
    }

    const sessionId = uuidv7();
    const refreshToken = generateOpaqueToken(32);
    const refreshHash = sha256Hex(refreshToken);

    await this.pool.query(
      `INSERT INTO platform_sessions (id, platform_user_id, refresh_token_hash, mfa_verified, expires_at, ip, user_agent)
       VALUES ($1, $2, $3, $4, now() + interval '12 hours', $5, $6)`,
      [sessionId, staff.id, refreshHash, mfaVerified, params.ip ?? null, params.userAgent ?? null],
    );

    const accessToken = await this.tokens.signMasterAccessToken({
      sub: staff.id,
      sid: sessionId,
      role: staff.role,
      mfa: mfaVerified,
    });

    if (mfaVerified) {
      await this.pool.query('UPDATE platform_users SET last_login_at = now() WHERE id = $1', [
        staff.id,
      ]);
      await this.audit.record({
        actorType: 'platform_user',
        actorId: staff.id,
        action: 'platform_auth.login',
        targetType: 'platform_user',
        targetId: staff.id,
        ip: params.ip,
      });
    }

    return {
      mfa_required: !mfaVerified,
      mfa_setup_required: !staff.mfa_enabled,
      access_token: accessToken,
      refresh_token: mfaVerified ? refreshToken : null,
      platform_user: {
        id: staff.id,
        email: staff.email,
        name: staff.name,
        role: staff.role,
        mfa_enabled: staff.mfa_enabled,
      },
    };
  }

  async setupMfa(auth: MasterAuthContext) {
    const { rows } = await this.pool.query<{ email: string; mfa_enabled: boolean }>(
      'SELECT email, mfa_enabled FROM platform_users WHERE id = $1',
      [auth.platformUserId],
    );
    const staff = rows[0];
    if (!staff) {
      throw new UnauthorizedException({ code: 'unauthorized', message: 'Staff user not found' });
    }
    if (staff.mfa_enabled) {
      throw new BadRequestException({
        code: 'mfa_already_enabled',
        message: 'TOTP MFA is already enabled on this account',
      });
    }

    const secret = generateTotpSecret();
    const encrypted = encryptAesGcm(secret, this.encryptionKey);
    await this.pool.query('UPDATE platform_users SET totp_secret_enc = $1 WHERE id = $2', [
      encrypted,
      auth.platformUserId,
    ]);

    return {
      secret,
      otpauth_uri: buildTotpUri(staff.email, 'Counter Desk Master', secret),
    };
  }

  async verifyMfa(auth: MasterAuthContext, code: string, ip?: string | null) {
    const { rows } = await this.pool.query<{
      id: string;
      email: string;
      name: string;
      role: PlatformRole;
      totp_secret_enc: string | null;
    }>(
      'SELECT id, email, name, role, totp_secret_enc FROM platform_users WHERE id = $1',
      [auth.platformUserId],
    );
    const staff = rows[0];
    if (!staff || !staff.totp_secret_enc) {
      throw new BadRequestException({
        code: 'mfa_not_configured',
        message: 'MFA setup has not been initialized',
      });
    }

    const secret = decryptAesGcm(staff.totp_secret_enc, this.encryptionKey);
    if (!verifyTotpCode(secret, code)) {
      throw new UnauthorizedException({
        code: 'mfa_invalid',
        message: 'Invalid TOTP authenticator code',
      });
    }

    await this.pool.query(
      'UPDATE platform_users SET mfa_enabled = true, last_login_at = now() WHERE id = $1',
      [staff.id],
    );

    const refreshToken = generateOpaqueToken(32);
    const refreshHash = sha256Hex(refreshToken);

    await this.pool.query(
      `UPDATE platform_sessions
          SET mfa_verified = true,
              refresh_token_hash = $1
        WHERE id = $2 AND revoked_at IS NULL`,
      [refreshHash, auth.sessionId],
    );

    const accessToken = await this.tokens.signMasterAccessToken({
      sub: staff.id,
      sid: auth.sessionId,
      role: staff.role,
      mfa: true,
    });

    await this.audit.record({
      actorType: 'platform_user',
      actorId: staff.id,
      action: 'platform_auth.mfa_verified',
      targetType: 'platform_user',
      targetId: staff.id,
      ip,
    });

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      platform_user: {
        id: staff.id,
        email: staff.email,
        name: staff.name,
        role: staff.role,
        mfa_enabled: true,
      },
    };
  }

  async refresh(refreshToken: string) {
    const tokenHash = sha256Hex(refreshToken);
    const { rows } = await this.pool.query<{
      id: string;
      platform_user_id: string;
      mfa_verified: boolean;
      revoked_at: Date | null;
      expires_at: Date;
      role: PlatformRole;
      status: string;
    }>(
      `SELECT ps.id, ps.platform_user_id, ps.mfa_verified, ps.revoked_at, ps.expires_at,
              pu.role, pu.status
         FROM platform_sessions ps
         JOIN platform_users pu ON pu.id = ps.platform_user_id
        WHERE ps.refresh_token_hash = $1 AND pu.deleted_at IS NULL`,
      [tokenHash],
    );

    const session = rows[0];
    if (
      !session ||
      !session.mfa_verified ||
      session.revoked_at !== null ||
      session.expires_at.getTime() <= Date.now() ||
      session.status !== 'active'
    ) {
      if (session) {
        await this.sessions.revokePlatformSession(session.id);
      }
      throw new UnauthorizedException({
        code: 'invalid_refresh_token',
        message: 'Platform refresh token is invalid or expired',
      });
    }

    const nextRefresh = generateOpaqueToken(32);
    const nextHash = sha256Hex(nextRefresh);

    const rotated = await this.pool.query(
      `UPDATE platform_sessions
          SET refresh_token_hash = $1,
              expires_at = now() + interval '12 hours'
        WHERE id = $2 AND refresh_token_hash = $3 AND revoked_at IS NULL`,
      [nextHash, session.id, tokenHash],
    );

    if (rotated.rowCount === 0) {
      throw new UnauthorizedException({
        code: 'invalid_refresh_token',
        message: 'Refresh token rotation failed',
      });
    }

    const accessToken = await this.tokens.signMasterAccessToken({
      sub: session.platform_user_id,
      sid: session.id,
      role: session.role,
      mfa: true,
    });

    return { access_token: accessToken, refresh_token: nextRefresh };
  }

  async logout(auth: MasterAuthContext): Promise<{ ok: true }> {
    await this.sessions.revokePlatformSession(auth.sessionId);
    return { ok: true };
  }

  async getMe(auth: MasterAuthContext) {
    const { rows } = await this.pool.query<{
      id: string;
      email: string;
      name: string;
      role: PlatformRole;
      mfa_enabled: boolean;
      last_login_at: Date | null;
    }>(
      'SELECT id, email, name, role, mfa_enabled, last_login_at FROM platform_users WHERE id = $1',
      [auth.platformUserId],
    );

    return {
      platform_user: rows[0] ?? null,
      permissions: PLATFORM_PERMISSIONS[auth.role],
    };
  }
}
