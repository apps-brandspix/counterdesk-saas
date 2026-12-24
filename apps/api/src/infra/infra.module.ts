import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongoClient, type Db } from 'mongodb';
import type { AppEnv } from '../config/env.schema.js';
import { ClinicCryptoService } from '../common/crypto/clinic-crypto.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { IdempotencyService } from '../common/http/idempotency.service.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { RealtimeBusService } from '../sync/realtime-bus.service.js';
import { IndexesService } from '../db/indexes.service.js';
import {
  MongoTransactionService,
  NumberSequenceRepository,
  TenantRepositoryFactory,
} from '../db/tenant-scoped.repository.js';
import { MONGO_CLIENT, MONGO_DB } from './infra.tokens.js';

export { MONGO_CLIENT, MONGO_DB };

@Global()
@Module({
  providers: [
    {
      provide: MONGO_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => {
        const uri = config.get('MONGODB_URI', { infer: true });
        return new MongoClient(uri, {
          maxPoolSize: 10,
          serverSelectionTimeoutMS: 10000,
        });
      },
    },
    {
      provide: MONGO_DB,
      inject: [MONGO_CLIENT, ConfigService],
      useFactory: async (
        client: MongoClient,
        config: ConfigService<AppEnv, true>,
      ): Promise<Db> => {
        const skip = config.get('SKIP_HEALTH_DEPS', { infer: true });
        if (!skip) {
          await client.connect();
        }
        return client.db(config.get('MONGODB_DB_NAME', { infer: true }));
      },
    },
    IndexesService,
    TenantRepositoryFactory,
    NumberSequenceRepository,
    MongoTransactionService,
    ClinicCryptoService,
    AuditService,
    IdempotencyService,
    PlanLimitService,
    RealtimeBusService,
  ],
  exports: [
    MONGO_CLIENT,
    MONGO_DB,
    IndexesService,
    TenantRepositoryFactory,
    NumberSequenceRepository,
    MongoTransactionService,
    ClinicCryptoService,
    AuditService,
    IdempotencyService,
    PlanLimitService,
    RealtimeBusService,
  ],
})
export class InfraModule implements OnModuleDestroy {
  constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient) {}

  async onModuleDestroy(): Promise<void> {
    await this.client.close().catch(() => undefined);
  }
}
