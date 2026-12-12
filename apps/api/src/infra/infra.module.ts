import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import type { AppEnv } from '../config/env.schema.js';
import { TenantDbService } from '../db/tenant-db.service.js';
import { IdempotencyService } from '../common/http/idempotency.service.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { ClinicCryptoService } from '../common/crypto/clinic-crypto.service.js';

import { PG_POOL, REDIS_CLIENT } from './infra.tokens.js';

export { PG_POOL, REDIS_CLIENT };

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => {
        const redisUrl = config.get('REDIS_URL', { infer: true });
        return {
          connection: {
            url: redisUrl,
            maxRetriesPerRequest: null,
            lazyConnect: true,
          },
        };
      },
    }),
  ],
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => {
        return new Pool({
          connectionString: config.get('DATABASE_URL', { infer: true }),
          max: 10,
        });
      },
    },
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => {
        return new Redis(config.get('REDIS_URL', { infer: true }), {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
        });
      },
    },
    TenantDbService,
    IdempotencyService,
    PlanLimitService,
    ClinicCryptoService,
  ],
  exports: [
    PG_POOL,
    REDIS_CLIENT,
    BullModule,
    TenantDbService,
    IdempotencyService,
    PlanLimitService,
    ClinicCryptoService,
  ],
})
export class InfraModule implements OnModuleDestroy {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end().catch(() => undefined);
    if (this.redis.status !== 'end') {
      await this.redis.quit().catch(() => this.redis.disconnect());
    }
  }
}
