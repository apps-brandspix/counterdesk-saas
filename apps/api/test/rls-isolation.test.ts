import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { migrateDown, migrateUp } from '../src/db/migrator.js';
import { SEED_IDS, seedDatabase } from '../src/db/seed.js';
import { TenantDbService } from '../src/db/tenant-db.service.js';

const testDatabaseUrl = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
const runDbTests = process.env['RUN_DB_TESTS'] === 'true' && Boolean(testDatabaseUrl);

describe.skipIf(!runDbTests)('PostgreSQL RLS Cross-Tenant Isolation & Migration Suite', () => {
  let pool: Pool;
  let tenantDb: TenantDbService;

  beforeAll(async () => {
    pool = new Pool({ connectionString: testDatabaseUrl, max: 10 });
    tenantDb = new TenantDbService(pool);

    // Ensure clean migration up -> seed -> idempotent seed
    await migrateUp(pool);
    await seedDatabase(pool);
    await seedDatabase(pool);
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('prevents Tenant A from reading Tenant B records across all tenant-owned tables', async () => {
    await tenantDb.withTenant(SEED_IDS.tenants.mobileShop, async (client) => {
      const customers = await client.query<{ id: string; tenant_id: string }>(
        'SELECT id, tenant_id FROM customers',
      );
      expect(customers.rows.length).toBeGreaterThan(0);
      expect(customers.rows.every((r) => r.tenant_id === SEED_IDS.tenants.mobileShop)).toBe(true);

      const tenantBCustomer = await client.query('SELECT id FROM customers WHERE id = $1', [
        SEED_IDS.customers.clinicCustomer,
      ]);
      expect(tenantBCustomer.rowCount).toBe(0);

      const tenantBAppt = await client.query('SELECT id FROM appointments WHERE id = $1', [
        SEED_IDS.appointments.clinicAppointment,
      ]);
      expect(tenantBAppt.rowCount).toBe(0);

      const tenantBCard = await client.query('SELECT id FROM service_cards WHERE id = $1', [
        SEED_IDS.cards.clinicCard,
      ]);
      expect(tenantBCard.rowCount).toBe(0);

      const memberships = await client.query<{ tenant_id: string }>(
        'SELECT tenant_id FROM memberships',
      );
      expect(memberships.rows.length).toBe(4);
      expect(memberships.rows.every((r) => r.tenant_id === SEED_IDS.tenants.mobileShop)).toBe(true);

      const seqs = await client.query<{ tenant_id: string }>(
        'SELECT tenant_id FROM number_sequences',
      );
      expect(seqs.rows.every((r) => r.tenant_id === SEED_IDS.tenants.mobileShop)).toBe(true);
    });
  });

  it('blocks cross-tenant INSERT, UPDATE, and DELETE under counterdesk_app RLS', async () => {
    // Cross-tenant INSERT must fail RLS WITH CHECK in its own transaction
    await expect(
      tenantDb.withTenant(SEED_IDS.tenants.mobileShop, async (client) => {
        await client.query(
          `INSERT INTO customers (tenant_id, name, phone_e164) VALUES ($1, 'Intruder', '+919111111111')`,
          [SEED_IDS.tenants.clinic],
        );
      }),
    ).rejects.toThrow(/row-level security/i);

    await tenantDb.withTenant(SEED_IDS.tenants.mobileShop, async (client) => {
      // Cross-tenant UPDATE affects 0 rows
      const upd = await client.query(`UPDATE customers SET name = 'Hacked' WHERE id = $1`, [
        SEED_IDS.customers.clinicCustomer,
      ]);
      expect(upd.rowCount).toBe(0);

      // Cross-tenant DELETE affects 0 rows
      const del = await client.query(`DELETE FROM service_cards WHERE id = $1`, [
        SEED_IDS.cards.clinicCard,
      ]);
      expect(del.rowCount).toBe(0);
    });
  });

  it('enforces RLS on card_payments, card_events, message_templates, message_log, devices, idempotency_keys, and tenant_sessions', async () => {
    // Seed Tenant B ledger & log rows using platform context
    await tenantDb.withPlatform(async (client) => {
      const paymentRes = await client.query<{ id: string }>(
        `INSERT INTO card_payments (tenant_id, card_id, amount_minor, method, is_advance, received_by_user_id)
         VALUES ($1, $2, 50000, 'cash', true, $3)
         RETURNING id`,
        [SEED_IDS.tenants.clinic, SEED_IDS.cards.clinicCard, SEED_IDS.users.clinicOwner],
      );
      const paymentId = paymentRes.rows[0]?.id;
      await client.query(
        `INSERT INTO card_events (tenant_id, card_id, type, amount_minor, payment_id, by_user_id)
         VALUES ($1, $2, 'payment', 50000, $3, $4)`,
        [SEED_IDS.tenants.clinic, SEED_IDS.cards.clinicCard, paymentId, SEED_IDS.users.clinicOwner],
      );
      await client.query(
        `INSERT INTO message_templates (tenant_id, key, body)
         VALUES ($1, 'confirm', 'Clinic template')
         ON CONFLICT (tenant_id, key) WHERE deleted_at IS NULL DO NOTHING`,
        [SEED_IDS.tenants.clinic],
      );
      await client.query(
        `INSERT INTO message_log (tenant_id, customer_id, ref_type, ref_id, template_key, body, channel, by_user_id)
         VALUES ($1, $2, 'appointment', $3, 'confirm', 'Masked', 'click_to_chat', $4)`,
        [
          SEED_IDS.tenants.clinic,
          SEED_IDS.customers.clinicCustomer,
          SEED_IDS.appointments.clinicAppointment,
          SEED_IDS.users.clinicOwner,
        ],
      );
      await client.query(
        `INSERT INTO devices (tenant_id, user_id, platform, push_token)
         VALUES ($1, $2, 'web', 'clinic-token-1')
         ON CONFLICT (tenant_id, push_token) WHERE deleted_at IS NULL DO NOTHING`,
        [SEED_IDS.tenants.clinic, SEED_IDS.users.clinicOwner],
      );
      await client.query(
        `INSERT INTO idempotency_keys (tenant_id, key, method, path, request_hash, response_status, response_body, expires_at)
         VALUES ($1, 'clinic-idem-1', 'POST', '/api/v1/customers', 'hash', 201, '{}'::jsonb, now() + interval '1 day')
         ON CONFLICT (tenant_id, key) DO NOTHING`,
        [SEED_IDS.tenants.clinic],
      );
    });

    // Tenant A cannot see any of Tenant B's rows
    await tenantDb.withTenant(SEED_IDS.tenants.mobileShop, async (client) => {
      for (const table of [
        'card_payments',
        'card_events',
        'message_templates',
        'message_log',
        'devices',
        'idempotency_keys',
        'tenant_sessions',
      ]) {
        const res = await client.query<{ tenant_id: string }>(`SELECT tenant_id FROM ${table}`);
        expect(res.rows.every((r) => r.tenant_id === SEED_IDS.tenants.mobileShop)).toBe(true);
      }

      // Append-only ledger immutability check: counterdesk_app cannot UPDATE/DELETE card_payments
      await expect(
        client.query(`UPDATE card_payments SET amount_minor = 1`),
      ).rejects.toThrow(/permission denied/i);
    });
  });

  it('fails closed when app.current_tenant_id is unset', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE counterdesk_app');

      const res = await client.query('SELECT id FROM customers');
      expect(res.rowCount).toBe(0);

      await expect(
        client.query(
          `INSERT INTO customers (tenant_id, name, phone_e164) VALUES ($1, 'NoContext', '+919222222222')`,
          [SEED_IDS.tenants.mobileShop],
        ),
      ).rejects.toThrow(/row-level security/i);

      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  });

  it('allocates sequential service card numbers atomically under concurrency', async () => {
    const prefix = 'RC';
    const parallelCount = 10;

    const allocated = await Promise.all(
      Array.from({ length: parallelCount }, () =>
        tenantDb.withTenant(SEED_IDS.tenants.mobileShop, (client) =>
          tenantDb.allocateCardNumber(client, SEED_IDS.tenants.mobileShop, prefix),
        ),
      ),
    );

    const unique = new Set(allocated);
    expect(unique.size).toBe(parallelCount);

    const numbers = allocated
      .map((code) => Number(code.replace(`${prefix}-`, '')))
      .sort((a, b) => a - b);
    for (let i = 1; i < numbers.length; i += 1) {
      expect(numbers[i]).toBe((numbers[i - 1] ?? 0) + 1);
    }
  });

  it('supports reversible rollback and clean re-migration', async () => {
    const rolled = await migrateDown(pool, 3);
    expect(rolled).toEqual([
      '0004_invitations_and_password_reset',
      '0003_tenant_tables_and_rls',
      '0002_platform_tables',
    ]);

    const reApplied = await migrateUp(pool);
    expect(reApplied).toEqual([
      '0002_platform_tables',
      '0003_tenant_tables_and_rls',
      '0004_invitations_and_password_reset',
    ]);

    await seedDatabase(pool);
  });
});
