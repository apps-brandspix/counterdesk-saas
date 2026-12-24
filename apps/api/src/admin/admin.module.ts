import { Module } from '@nestjs/common';
import { MasterBootstrapService } from '../db/master-bootstrap.service.js';
import { AdminOpsController } from './admin-ops.controller.js';
import { AdminOpsService } from './admin-ops.service.js';
import { AdminTenantsController } from './admin-tenants.controller.js';
import { AdminTenantsService } from './admin-tenants.service.js';

@Module({
  controllers: [AdminTenantsController, AdminOpsController],
  providers: [AdminTenantsService, AdminOpsService, MasterBootstrapService],
})
export class AdminModule {}
