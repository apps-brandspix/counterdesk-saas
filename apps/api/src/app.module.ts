import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.schema.js';
import { InfraModule } from './infra/infra.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthModule } from './health/health.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env', 'atlas-credentials.env', '../../atlas-credentials.env'],
      validate: validateEnv,
    }),
    InfraModule,
    AuthModule,
    HealthModule,
  ],
})
export class AppModule {}
