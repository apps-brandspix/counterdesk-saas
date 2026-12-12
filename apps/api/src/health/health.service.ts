import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Pool } from 'pg';
import type { Redis } from 'ioredis';
import type { components } from '@counterdesk/contracts';
import type { AppEnv } from '../config/env.schema.js';
import { PG_POOL, REDIS_CLIENT } from '../infra/infra.tokens.js';

type DependencyStatus = components['schemas']['DependencyStatus'];
type HealthResponse = components['schemas']['HealthResponse'];

@Injectable()
export class HealthService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService<AppEnv, true>,
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async check(serviceName: string): Promise<HealthResponse> {
    const skip = this.config.get('SKIP_HEALTH_DEPS', { infer: true });

    let postgres: DependencyStatus = 'skipped';
    let redis: DependencyStatus = 'skipped';

    if (!skip) {
      postgres = await this.checkPostgres();
      redis = await this.checkRedis();
    }

    const healthy = postgres !== 'down' && redis !== 'down';
    const payload: HealthResponse = {
      status: healthy ? 'ok' : 'degraded',
      service: serviceName,
      timestamp: new Date().toISOString(),
      checks: { postgres, redis },
    };

    if (!healthy) {
      throw new ServiceUnavailableException({
        code: 'service_unavailable',
        message: 'One or more backing dependencies are unavailable',
      });
    }

    return payload;
  }

  private async checkPostgres(): Promise<DependencyStatus> {
    try {
      await this.pool.query('SELECT 1');
      return 'up';
    } catch {
      return 'down';
    }
  }

  private async checkRedis(): Promise<DependencyStatus> {
    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const pong = await this.redis.ping();
      return pong === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }
}
