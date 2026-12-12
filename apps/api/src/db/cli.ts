import 'dotenv/config';
import { Pool } from 'pg';
import { migrateDown, migrateUp } from './migrator.js';
import { seedDatabase } from './seed.js';

async function main() {
  const cmd = process.argv[2];
  const databaseUrl = process.env['DATABASE_URL'];

  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  const pool = new Pool({ connectionString: databaseUrl });

  try {
    if (cmd === 'migrate') {
      const applied = await migrateUp(pool);
      console.log('Migrations applied:', applied.length ? applied.join(', ') : 'none (up to date)');
    } else if (cmd === 'rollback') {
      const steps = Number(process.argv[3] ?? '1');
      const rolled = await migrateDown(pool, Number.isFinite(steps) ? steps : 1);
      console.log('Migrations rolled back:', rolled.length ? rolled.join(', ') : 'none');
    } else if (cmd === 'seed') {
      await seedDatabase(pool);
      console.log('Seed completed successfully.');
    } else {
      console.error('Usage: tsx src/db/cli.ts <migrate|rollback|seed>');
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

void main();
