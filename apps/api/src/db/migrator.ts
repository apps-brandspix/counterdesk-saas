import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Pool } from 'pg';

const DEFAULT_MIGRATIONS_DIR = resolve(import.meta.dirname, 'migrations');

interface MigrationPair {
  id: string;
  upFile: string;
  downFile: string;
}

function loadMigrationPairs(migrationsDir: string): MigrationPair[] {
  const files = readdirSync(migrationsDir);
  const upFiles = files.filter((f) => f.endsWith('.up.sql')).sort();

  return upFiles.map((upFile) => {
    const id = upFile.replace(/\.up\.sql$/, '');
    const downFile = `${id}.down.sql`;
    if (!files.includes(downFile)) {
      throw new Error(`Missing rollback migration file: ${downFile}`);
    }
    return { id, upFile, downFile };
  });
}

async function ensureMigrationsTable(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

export async function migrateUp(
  pool: Pool,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
): Promise<string[]> {
  const lockClient = await pool.connect();
  try {
    await lockClient.query('SELECT pg_advisory_lock(72839104)');
    await ensureMigrationsTable(pool);
    const { rows } = await pool.query<{ id: string }>('SELECT id FROM schema_migrations ORDER BY id');
    const applied = new Set(rows.map((r) => r.id));

    const pairs = loadMigrationPairs(migrationsDir);
    const newlyApplied: string[] = [];

    for (const pair of pairs) {
      if (applied.has(pair.id)) {
        continue;
      }

      const sql = readFileSync(join(migrationsDir, pair.upFile), 'utf8');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [pair.id]);
        await client.query('COMMIT');
        newlyApplied.push(pair.id);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    return newlyApplied;
  } finally {
    await lockClient.query('SELECT pg_advisory_unlock(72839104)').catch(() => undefined);
    lockClient.release();
  }
}

export async function migrateDown(
  pool: Pool,
  steps = 1,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
): Promise<string[]> {
  await ensureMigrationsTable(pool);
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM schema_migrations ORDER BY id DESC LIMIT $1',
    [steps],
  );
  if (rows.length === 0) {
    return [];
  }

  const pairsById = new Map(loadMigrationPairs(migrationsDir).map((p) => [p.id, p]));
  const rolledBack: string[] = [];

  for (const row of rows) {
    const pair = pairsById.get(row.id);
    if (!pair) {
      throw new Error(`Cannot rollback unknown migration: ${row.id}`);
    }
    const sql = readFileSync(join(migrationsDir, pair.downFile), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('DELETE FROM schema_migrations WHERE id = $1', [pair.id]);
      await client.query('COMMIT');
      rolledBack.push(pair.id);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return rolledBack;
}
