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

  const tenantOrigin = config.get('TENANT_ORIGIN', { infer: true });
  const masterOrigin = config.get('MASTER_ORIGIN', { infer: true });
  const allowedOrigins = Array.from(
    new Set(
      [tenantOrigin, masterOrigin].flatMap((origin) => {
        const list = [origin];
        if (origin.includes('://localhost')) {
          list.push(origin.replace('://localhost', '://127.0.0.1'));
        } else if (origin.includes('://127.0.0.1')) {
          list.push(origin.replace('://127.0.0.1', '://localhost'));
        }
        return list;
      }),
    ),
  );

  app.use(helmet());
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();

  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);
  Logger.log(`Counter Desk API listening on port ${port}`, 'Bootstrap');
}

void bootstrap();
