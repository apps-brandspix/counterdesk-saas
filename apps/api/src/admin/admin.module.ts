import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { AdminOpsController } from './admin-ops.controller.js';
import { AdminOpsService } from './admin-ops.service.js';
import { AdminTenantsController } from './admin-tenants.controller.js';
import { AdminTenantsService } from './admin-tenants.service.js';

@Module({
  imports: [BillingModule],
  controllers: [AdminTenantsController, AdminOpsController],
  providers: [AdminTenantsService, AdminOpsService],
})
export class AdminModule {}
