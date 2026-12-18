import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import { seedDevDatabase } from './seed.js';

function loadEnvFile(filePath: string) {
  if (!existsSync(filePath)) return;
  for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  const root = path.resolve(process.cwd(), '..', '..');
  loadEnvFile(path.join(root, 'apps', 'api', '.env'));
  loadEnvFile(path.join(process.cwd(), '.env'));
  loadEnvFile(path.join(root, '.env'));
  loadEnvFile(path.join(root, 'atlas-credentials.env'));

  const uri = process.env['MONGODB_URI'];
  const dbName = process.env['MONGODB_DB_NAME'] ?? 'counterdesk';
  if (!uri) {
    throw new Error('MONGODB_URI is required to run db:seed:dev');
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    await seedDevDatabase(client.db(dbName));
    console.log(`[seed] Dev database seeded (${dbName}).`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
