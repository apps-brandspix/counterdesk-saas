import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Db } from 'mongodb';
import type { components } from '@counterdesk/contracts';
import type { AppEnv } from '../config/env.schema.js';
import { MONGO_DB } from '../infra/infra.tokens.js';

type DependencyStatus = components['schemas']['DependencyStatus'];
type HealthResponse = components['schemas']['HealthResponse'];

@Injectable()
export class HealthService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService<AppEnv, true>,
    @Inject(MONGO_DB) private readonly db: Db,
  ) {}

  async check(serviceName: string): Promise<HealthResponse> {
    const skip = this.config.get('SKIP_HEALTH_DEPS', { infer: true });

    let mongodb: DependencyStatus = 'skipped';

    if (!skip) {
      mongodb = await this.checkMongo();
    }

    const healthy = mongodb !== 'down';
    const payload: HealthResponse = {
      status: healthy ? 'ok' : 'degraded',
      service: serviceName,
      timestamp: new Date().toISOString(),
      checks: { mongodb },
    };

    if (!healthy) {
      throw new ServiceUnavailableException({
        code: 'service_unavailable',
        message: 'MongoDB dependency is unavailable',
      });
    }

    return payload;
  }

  private async checkMongo(): Promise<DependencyStatus> {
    try {
      await this.db.command({ ping: 1 });
      return 'up';
    } catch {
      return 'down';
    }
  }
}
