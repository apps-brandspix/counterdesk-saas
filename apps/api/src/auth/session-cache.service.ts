import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Pool } from 'pg';
import type { TenantRole } from '@counterdesk/contracts/permissions';
import { PG_POOL, REDIS_CLIENT } from '../infra/infra.tokens.js';

export interface LiveMembershipState {
  membershipId: string;
  tenantId: string;
  userId: string;
  role: TenantRole;
  membershipStatus: 'invited' | 'active' | 'deactivated';
  permissionVersion: number;
  tenantStatus: 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled';
  userStatus: 'active' | 'locked' | 'disabled';
}

export interface LiveSessionState {
  sessionId: string;
  revoked: boolean;
  isReadOnly: boolean;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

@Injectable()
export class SessionCacheService {
  private readonly localMembershipCache = new Map<string, CacheEntry<LiveMembershipState>>();
  private readonly localRevokedSessions = new Map<string, number>();

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private isRedisReady(): boolean {
    return this.redis.status === 'ready';
  }

  async getLiveMembershipState(membershipId: string): Promise<LiveMembershipState | null> {
    const cacheKey = `cd:mem:${membershipId}`;
    const now = Date.now();

    if (this.isRedisReady()) {
      const cached = await this.redis.get(cacheKey).catch(() => null);
      if (cached) {
        return JSON.parse(cached) as LiveMembershipState;
      }
    } else {
      const entry = this.localMembershipCache.get(cacheKey);
      if (entry && entry.expiresAt > now) {
        return entry.value;
      }
    }

    const { rows } = await this.pool.query<{
      id: string;
      tenant_id: string;
      user_id: string;
      role: TenantRole;
      membership_status: LiveMembershipState['membershipStatus'];
      permission_version: number;
      tenant_status: LiveMembershipState['tenantStatus'];
      user_status: LiveMembershipState['userStatus'];
    }>(
      `SELECT m.id, m.tenant_id, m.user_id, m.role, m.status AS membership_status,
              m.permission_version, t.status AS tenant_status, u.status AS user_status
         FROM memberships m
         JOIN tenants t ON t.id = m.tenant_id
         JOIN users u ON u.id = m.user_id
        WHERE m.id = $1 AND m.deleted_at IS NULL AND t.deleted_at IS NULL AND u.deleted_at IS NULL`,
      [membershipId],
    );

    const row = rows[0];
    if (!row) {
      return null;
    }

    const state: LiveMembershipState = {
      membershipId: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      role: row.role,
      membershipStatus: row.membership_status,
      permissionVersion: row.permission_version,
      tenantStatus: row.tenant_status,
      userStatus: row.user_status,
    };

    if (this.isRedisReady()) {
      await this.redis.set(cacheKey, JSON.stringify(state), 'EX', 5).catch(() => undefined);
    } else {
      this.localMembershipCache.set(cacheKey, { value: state, expiresAt: now + 5000 });
    }

    return state;
  }

  async isTenantSessionValid(sessionId: string): Promise<LiveSessionState> {
    const revKey = `cd:rev:tsess:${sessionId}`;
    if (this.isRedisReady()) {
      const revoked = await this.redis.get(revKey).catch(() => null);
      if (revoked === '1') {
        return { sessionId, revoked: true, isReadOnly: false };
      }
    } else {
      const exp = this.localRevokedSessions.get(revKey);
      if (exp && exp > Date.now()) {
        return { sessionId, revoked: true, isReadOnly: false };
      }
    }

    const { rows } = await this.pool.query<{
      revoked_at: Date | null;
      expires_at: Date;
      is_read_only: boolean;
    }>('SELECT revoked_at, expires_at, is_read_only FROM tenant_sessions WHERE id = $1', [
      sessionId,
    ]);

    const row = rows[0];
    if (!row || row.revoked_at !== null || row.expires_at.getTime() <= Date.now()) {
      return { sessionId, revoked: true, isReadOnly: false };
    }

    return { sessionId, revoked: false, isReadOnly: row.is_read_only };
  }

  async isPlatformSessionValid(sessionId: string): Promise<boolean> {
    const revKey = `cd:rev:psess:${sessionId}`;
    if (this.isRedisReady()) {
      const revoked = await this.redis.get(revKey).catch(() => null);
      if (revoked === '1') {
        return false;
      }
    } else {
      const exp = this.localRevokedSessions.get(revKey);
      if (exp && exp > Date.now()) {
        return false;
      }
    }

    const { rows } = await this.pool.query<{
      revoked_at: Date | null;
      expires_at: Date;
      status: string;
    }>(
      `SELECT ps.revoked_at, ps.expires_at, pu.status
         FROM platform_sessions ps
         JOIN platform_users pu ON pu.id = ps.platform_user_id
        WHERE ps.id = $1 AND pu.deleted_at IS NULL`,
      [sessionId],
    );

    const row = rows[0];
    if (
      !row ||
      row.revoked_at !== null ||
      row.expires_at.getTime() <= Date.now() ||
      row.status !== 'active'
    ) {
      return false;
    }

    return true;
  }

  async invalidateMembership(membershipId: string): Promise<void> {
    const cacheKey = `cd:mem:${membershipId}`;
    this.localMembershipCache.delete(cacheKey);
    if (this.isRedisReady()) {
      await this.redis.del(cacheKey).catch(() => undefined);
    }
  }

  async revokeTenantSession(sessionId: string): Promise<void> {
    await this.pool.query(
      'UPDATE tenant_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL',
      [sessionId],
    );
    const revKey = `cd:rev:tsess:${sessionId}`;
    this.localRevokedSessions.set(revKey, Date.now() + 900_000);
    if (this.isRedisReady()) {
      await this.redis.set(revKey, '1', 'EX', 900).catch(() => undefined);
    }
  }

  async revokeMembershipSessions(membershipId: string): Promise<void> {
    const { rows } = await this.pool.query<{ id: string }>(
      `UPDATE tenant_sessions
          SET revoked_at = now()
        WHERE membership_id = $1 AND revoked_at IS NULL
        RETURNING id`,
      [membershipId],
    );

    await this.invalidateMembership(membershipId);
    for (const row of rows) {
      const revKey = `cd:rev:tsess:${row.id}`;
      this.localRevokedSessions.set(revKey, Date.now() + 900_000);
      if (this.isRedisReady()) {
        await this.redis.set(revKey, '1', 'EX', 900).catch(() => undefined);
      }
    }
  }

  async revokePlatformSession(sessionId: string): Promise<void> {
    await this.pool.query(
      'UPDATE platform_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL',
      [sessionId],
    );
    const revKey = `cd:rev:psess:${sessionId}`;
    this.localRevokedSessions.set(revKey, Date.now() + 900_000);
    if (this.isRedisReady()) {
      await this.redis.set(revKey, '1', 'EX', 900).catch(() => undefined);
    }
  }
}
