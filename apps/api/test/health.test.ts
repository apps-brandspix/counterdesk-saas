import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter.js';
import { maskEmail, maskPhone } from '../src/common/logging/pii-mask.js';

describe('API Health & PII Masking', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns ok on /api/v1/health and /admin/v1/health', async () => {
    const tenantRes = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(tenantRes.body.status).toBe('ok');
    expect(tenantRes.body.service).toBe('servicecard-api-tenant');
    expect(tenantRes.body.checks.mongodb).toBeDefined();
    expect('commit' in tenantRes.body).toBe(true);

    const adminRes = await request(app.getHttpServer()).get('/admin/v1/health').expect(200);
    expect(adminRes.body.status).toBe('ok');
    expect(adminRes.body.service).toBe('servicecard-api-admin');
    expect(adminRes.body.checks.mongodb).toBeDefined();
  });

  it('formats unknown routes with standardized error shape', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nonexistent').expect(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('masks PII in logging helpers', () => {
    expect(maskPhone('+919876543210')).toBe('+919xxxxxx10');
    expect(maskEmail('owner@shop.in')).toBe('ow***@shop.in');
  });
});
