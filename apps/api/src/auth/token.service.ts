import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { jwtVerify, SignJWT } from 'jose';
import type { PlatformRole, TenantRole } from '@counterdesk/contracts/permissions';
import type { AppEnv } from '../config/env.schema.js';

export interface TenantAccessPayload {
  sub: string;
  tid: string;
  mid: string;
  sid: string;
  role: TenantRole;
  pv: number;
  ro?: boolean;
  impBy?: string;
}

export interface MasterAccessPayload {
  sub: string;
  sid: string;
  role: PlatformRole;
  mfa: boolean;
}

const ISSUER = 'counterdesk-api';
const TENANT_AUD = 'counterdesk-tenant';
const MASTER_AUD = 'counterdesk-master';

@Injectable()
export class TokenService {
  private readonly tenantKey: Uint8Array;
  private readonly masterKey: Uint8Array;

  constructor(@Inject(ConfigService) config: ConfigService<AppEnv, true>) {
    this.tenantKey = new TextEncoder().encode(config.get('JWT_TENANT_SECRET', { infer: true }));
    this.masterKey = new TextEncoder().encode(config.get('JWT_MASTER_SECRET', { infer: true }));
  }

  async signTenantAccessToken(payload: TenantAccessPayload): Promise<string> {
    return new SignJWT({
      tid: payload.tid,
      mid: payload.mid,
      sid: payload.sid,
      role: payload.role,
      pv: payload.pv,
      ...(payload.ro ? { ro: true } : {}),
      ...(payload.impBy ? { impBy: payload.impBy } : {}),
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(payload.sub)
      .setIssuer(ISSUER)
      .setAudience(TENANT_AUD)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(this.tenantKey);
  }

  async verifyTenantAccessToken(token: string): Promise<TenantAccessPayload> {
    try {
      const { payload } = await jwtVerify(token, this.tenantKey, {
        issuer: ISSUER,
        audience: TENANT_AUD,
      });

      if (
        typeof payload.sub !== 'string' ||
        typeof payload['tid'] !== 'string' ||
        typeof payload['mid'] !== 'string' ||
        typeof payload['sid'] !== 'string' ||
        typeof payload['role'] !== 'string' ||
        typeof payload['pv'] !== 'number'
      ) {
        throw new Error('Malformed tenant token claims');
      }

      return {
        sub: payload.sub,
        tid: payload['tid'],
        mid: payload['mid'],
        sid: payload['sid'],
        role: payload['role'] as TenantRole,
        pv: payload['pv'],
        ro: payload['ro'] === true,
        impBy: typeof payload['impBy'] === 'string' ? payload['impBy'] : undefined,
      };
    } catch {
      throw new UnauthorizedException({
        code: 'invalid_token',
        message: 'Invalid or expired tenant access token',
      });
    }
  }

  async signMasterAccessToken(payload: MasterAccessPayload): Promise<string> {
    return new SignJWT({
      sid: payload.sid,
      role: payload.role,
      mfa: payload.mfa,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(payload.sub)
      .setIssuer(ISSUER)
      .setAudience(MASTER_AUD)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(this.masterKey);
  }

  async verifyMasterAccessToken(token: string): Promise<MasterAccessPayload> {
    try {
      const { payload } = await jwtVerify(token, this.masterKey, {
        issuer: ISSUER,
        audience: MASTER_AUD,
      });

      if (
        typeof payload.sub !== 'string' ||
        typeof payload['sid'] !== 'string' ||
        typeof payload['role'] !== 'string' ||
        typeof payload['mfa'] !== 'boolean'
      ) {
        throw new Error('Malformed master token claims');
      }

      return {
        sub: payload.sub,
        sid: payload['sid'],
        role: payload['role'] as PlatformRole,
        mfa: payload['mfa'],
      };
    } catch {
      throw new UnauthorizedException({
        code: 'invalid_token',
        message: 'Invalid or expired platform access token',
      });
    }
  }
}
