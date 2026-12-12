import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { PG_POOL } from '../infra/infra.tokens.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class TenantDbService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  /**
   * Executes a callback inside a transaction under the non-superuser `counterdesk_app`
   * role with PostgreSQL RLS tenant context locked to `tenantId`.
   */
  async withTenant<T>(tenantId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    if (!UUID_REGEX.test(tenantId)) {
      throw new Error('Invalid tenant UUID for RLS context');
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE counterdesk_app');
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantId]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Executes a callback inside a platform transaction (admin, auth, webhooks).
   */
  async withPlatform<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Atomically allocates the next sequential service card number for a tenant.
   */
  async allocateCardNumber(client: PoolClient, tenantId: string, prefix: string): Promise<string> {
    const res = await client.query<{ seq: number }>(
      `UPDATE number_sequences
         SET next_value = next_value + 1
       WHERE tenant_id = $1 AND name = 'service_card'
       RETURNING next_value - 1 AS seq`,
      [tenantId],
    );

    const row = res.rows[0];
    if (!row) {
      throw new Error(`Missing service_card sequence for tenant ${tenantId}`);
    }

    return `${prefix}-${row.seq}`;
  }
}
