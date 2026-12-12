import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter.js';
import { migrateUp } from '../src/db/migrator.js';
import { SEED_IDS, seedDatabase } from '../src/db/seed.js';
import { PG_POOL } from '../src/infra/infra.tokens.js';

const testDatabaseUrl = process.env['TEST_DATABASE_URL'] ?? process.env['DATABASE_URL'];
const runDbTests = process.env['RUN_DB_TESTS'] === 'true' && Boolean(testDatabaseUrl);

describe.skipIf(!runDbTests)('Phase 8 Security Headers, CORS, Concurrency & Latency Hardening', () => {
  let app: INestApplication;
  let pool: Pool;
  const devPassword = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';
  let ownerToken = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.use(helmet());
    app.enableCors({
      origin: ['http://localhost:3001', 'http://localhost:3002'],
      credentials: true,
    });
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();

    pool = app.get<Pool>(PG_POOL);
    await migrateUp(pool);
    await seedDatabase(pool);

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@srimobile.local', password: devPassword })
      .expect(200);
    ownerToken = login.body.access_token as string;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('sets helmet security headers and restricts CORS origins', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:3001')
      .expect(200);

    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3001');

    const disallowed = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example')
      .expect(200);

    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('Scenario I: handles 10 concurrent HTTP POST /api/v1/cards requests with unique sequential numbers', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        request(app.getHttpServer())
          .post('/api/v1/cards')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            customer_id: SEED_IDS.customers.mobileCustomer,
            item: `Concurrent Device ${idx}`,
            amount_minor: 50000,
          }),
      ),
    );

    for (const res of results) {
      expect(res.status).toBe(201);
    }

    const cardNumbers = results.map((r) => r.body.number as string);
    expect(new Set(cardNumbers).size).toBe(10);

    const seqs = cardNumbers
      .map((n) => Number(n.split('-')[1]))
      .sort((a, b) => a - b);
    for (let i = 1; i < seqs.length; i += 1) {
      expect(seqs[i]).toBe((seqs[i - 1] ?? 0) + 1);
    }
  });

  it('meets API server latency target (< 300ms) on core endpoints', async () => {
    const start = performance.now();
    await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(300);
  });
});
