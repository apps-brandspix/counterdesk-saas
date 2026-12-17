import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.schema.js';
import { InfraModule } from './infra/infra.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthModule } from './health/health.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { CardsModule } from './cards/cards.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { TeamModule } from './team/team.module.js';
import { ShopModule } from './shop/shop.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { SyncModule } from './sync/sync.module.js';
import { BillingModule } from './billing/billing.module.js';
import { AdminModule } from './admin/admin.module.js';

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
    CustomersModule,
    AppointmentsModule,
    CardsModule,
    MessagesModule,
    DashboardModule,
    TeamModule,
    ShopModule,
    ReportsModule,
    SyncModule,
    BillingModule,
    AdminModule,
  ],
})
export class AppModule {}
