import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { ApiExceptionFilter } from './common/filters/api-exception.filter.js';
import type { AppEnv } from './config/env.schema.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);

  app.use(helmet());
  app.enableCors({
    origin: [
      config.get('TENANT_ORIGIN', { infer: true }),
      config.get('MASTER_ORIGIN', { infer: true }),
    ],
    credentials: true,
  });

  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();

  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);
  Logger.log(`Counter Desk API listening on port ${port}`, 'Bootstrap');
}

void bootstrap();
