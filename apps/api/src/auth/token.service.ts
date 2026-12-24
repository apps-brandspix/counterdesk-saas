import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SignJWT, jwtVerify } from 'jose';
import type { Db } from 'mongodb';
import type { AppEnv } from '../config/env.schema.js';
import {
  COLLECTIONS,
  type PlatformRole,
  type RefreshTokenDoc,
  type TenantRole,
} from '../db/collections.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import { generateOpaqueToken, sha256Hex } from '../common/crypto/crypto.utils.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';

export interface TenantAccessClaims {
  sub: string;
  tenant_id: string;
  role: TenantRole;
  typ: 'access';
  impersonated_by?: string;
}

export interface MasterAccessClaims {
  sub: string;
  role: PlatformRole;
  typ: 'access';
}

export interface MasterMfaPendingClaims {
  sub: string;
  role: PlatformRole;
  email: string;
  typ: 'mfa_pending';
}

export interface SignupTokenClaims {
  sub: string;
  channel: 'sms' | 'email' | 'whatsapp';
  destination: string;
  typ: 'signup';
}

const ACCESS_TTL = '15m';
const MFA_PENDING_TTL = '5m';
const REFRESH_TTL_DAYS = 30;
const IMPERSONATION_TTL = '30m';

@Injectable()
export class TokenService {
  private readonly tenantSecret: Uint8Array;
  private readonly masterSecret: Uint8Array;

  constructor(
    @Inject(ConfigService) config: ConfigService<AppEnv, true>,
    @Inject(MONGO_DB) private readonly db: Db,
  ) {
    this.tenantSecret = new TextEncoder().encode(config.get('JWT_TENANT_SECRET', { infer: true }));
    this.masterSecret = new TextEncoder().encode(config.get('JWT_MASTER_SECRET', { infer: true }));
  }

  async signTenantAccessToken(claims: Omit<TenantAccessClaims, 'typ'>): Promise<string> {
    return new SignJWT({ ...claims, typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('counterdesk-api')
      .setAudience('tenant')
      .setIssuedAt()
      .setExpirationTime(claims.impersonated_by ? IMPERSONATION_TTL : ACCESS_TTL)
      .sign(this.tenantSecret);
  }

  async signSignupToken(params: {
    userId: string;
    channel: 'sms' | 'email' | 'whatsapp';
    destination: string;
  }): Promise<string> {
    return new SignJWT({
      sub: params.userId,
      channel: params.channel,
      destination: params.destination,
      typ: 'signup',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('counterdesk-api')
      .setAudience('tenant-signup')
      .setIssuedAt()
      .setExpirationTime('30m')
      .sign(this.tenantSecret);
  }

  async verifySignupToken(token: string): Promise<SignupTokenClaims> {
    try {
      const { payload } = await jwtVerify(token, this.tenantSecret, {
        issuer: 'counterdesk-api',
        audience: 'tenant-signup',
      });
      if (payload['typ'] !== 'signup' || typeof payload.sub !== 'string') {
        throw new Error('Invalid signup token');
      }
      return payload as unknown as SignupTokenClaims;
    } catch {
      throw new UnauthorizedException({
        code: 'invalid_signup_token',
        message: 'Signup token is invalid or expired',
      });
    }
  }

  async verifyTenantAccessToken(token: string): Promise<TenantAccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.tenantSecret, {
        issuer: 'counterdesk-api',
        audience: 'tenant',
      });
      if (
        payload['typ'] !== 'access' ||
        typeof payload.sub !== 'string' ||
        typeof payload['tenant_id'] !== 'string' ||
        typeof payload['role'] !== 'string'
      ) {
        throw new Error('Invalid tenant token');
      }
      return payload as unknown as TenantAccessClaims;
    } catch {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Invalid or expired tenant access token',
      });
    }
  }

  async signMasterAccessToken(claims: Omit<MasterAccessClaims, 'typ'>): Promise<string> {
    return new SignJWT({ ...claims, typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('counterdesk-api')
      .setAudience('master')
      .setIssuedAt()
      .setExpirationTime(ACCESS_TTL)
      .sign(this.masterSecret);
  }

  async signMasterMfaPendingToken(claims: Omit<MasterMfaPendingClaims, 'typ'>): Promise<string> {
    return new SignJWT({ ...claims, typ: 'mfa_pending' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('counterdesk-api')
      .setAudience('master-mfa')
      .setIssuedAt()
      .setExpirationTime(MFA_PENDING_TTL)
      .sign(this.masterSecret);
  }

  async verifyMasterMfaPendingToken(token: string): Promise<MasterMfaPendingClaims> {
    try {
      const { payload } = await jwtVerify(token, this.masterSecret, {
        issuer: 'counterdesk-api',
        audience: 'master-mfa',
      });
      if (
        payload['typ'] !== 'mfa_pending' ||
        typeof payload.sub !== 'string' ||
        typeof payload['role'] !== 'string' ||
        typeof payload['email'] !== 'string'
      ) {
        throw new Error('Invalid master MFA pending token');
      }
      return payload as unknown as MasterMfaPendingClaims;
    } catch {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'MFA verification session is invalid or expired. Please sign in again.',
      });
    }
  }

  async verifyMasterAccessToken(token: string): Promise<MasterAccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.masterSecret, {
        issuer: 'counterdesk-api',
        audience: 'master',
      });
      if (
        payload['typ'] !== 'access' ||
        typeof payload.sub !== 'string' ||
        typeof payload['role'] !== 'string'
      ) {
        throw new Error('Invalid master token');
      }
      return payload as unknown as MasterAccessClaims;
    } catch {
      throw new UnauthorizedException({
        code: 'unauthorized',
        message: 'Invalid or expired master access token',
      });
    }
  }

  async issueRefreshToken(params: {
    subjectType: 'tenant' | 'master';
    subjectId: string;
    tenantId: string | null;
    familyId?: string;
  }): Promise<{ rawToken: string; doc: RefreshTokenDoc }> {
    const rawToken = generateOpaqueToken(32);
    const now = new Date();
    const doc: RefreshTokenDoc = {
      _id: uuidv7(),
      subject_type: params.subjectType,
      subject_id: params.subjectId,
      tenantId: params.tenantId,
      family_id: params.familyId ?? uuidv7(),
      token_hash: sha256Hex(rawToken),
      revoked_at: null,
      replaced_by_id: null,
      expires_at: new Date(now.getTime() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
      created_at: now,
    };
    await this.db.collection<RefreshTokenDoc>(COLLECTIONS.REFRESH_TOKENS).insertOne(doc);
    return { rawToken, doc };
  }

  async rotateRefreshToken(
    subjectType: 'tenant' | 'master',
    rawToken: string,
  ): Promise<{ subjectId: string; tenantId: string | null; familyId: string; newRawToken: string }> {
    const col = this.db.collection<RefreshTokenDoc>(COLLECTIONS.REFRESH_TOKENS);
    const tokenHash = sha256Hex(rawToken);
    const existing = await col.findOne({ token_hash: tokenHash, subject_type: subjectType });

    if (!existing) {
      throw new UnauthorizedException({
        code: 'invalid_refresh_token',
        message: 'Refresh token is invalid',
      });
    }

    const now = new Date();
    if (existing.revoked_at !== null) {
      // Reuse detected: revoke entire family immediately
      await col.updateMany(
        { family_id: existing.family_id, revoked_at: null },
        { $set: { revoked_at: now } },
      );
      throw new UnauthorizedException({
        code: 'token_reused',
        message: 'Refresh token reuse detected. Session revoked.',
      });
    }

    if (existing.expires_at <= now) {
      throw new UnauthorizedException({
        code: 'refresh_token_expired',
        message: 'Refresh token has expired',
      });
    }

    const next = await this.issueRefreshToken({
      subjectType,
      subjectId: existing.subject_id,
      tenantId: existing.tenantId,
      familyId: existing.family_id,
    });

    await col.updateOne(
      { _id: existing._id },
      { $set: { revoked_at: now, replaced_by_id: next.doc._id } },
    );

    return {
      subjectId: existing.subject_id,
      tenantId: existing.tenantId,
      familyId: existing.family_id,
      newRawToken: next.rawToken,
    };
  }

  async revokeRefreshToken(subjectType: 'tenant' | 'master', rawToken: string): Promise<void> {
    const tokenHash = sha256Hex(rawToken);
    const existing = await this.db
      .collection<RefreshTokenDoc>(COLLECTIONS.REFRESH_TOKENS)
      .findOne({ token_hash: tokenHash, subject_type: subjectType });
    if (existing) {
      await this.db
        .collection<RefreshTokenDoc>(COLLECTIONS.REFRESH_TOKENS)
        .updateMany({ family_id: existing.family_id, revoked_at: null }, { $set: { revoked_at: new Date() } });
    }
  }

  async revokeAllForSubject(subjectType: 'tenant' | 'master', subjectId: string): Promise<void> {
    await this.db
      .collection<RefreshTokenDoc>(COLLECTIONS.REFRESH_TOKENS)
      .updateMany(
        { subject_type: subjectType, subject_id: subjectId, revoked_at: null },
        { $set: { revoked_at: new Date() } },
      );
  }
}
