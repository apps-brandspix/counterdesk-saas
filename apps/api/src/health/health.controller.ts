import { Controller, Get, Inject } from '@nestjs/common';
import { HealthService } from './health.service.js';

@Controller()
export class HealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get(['api', 'api/health', 'api/v1/health'])
  getTenantHealth() {
    return this.health.check('counterdesk-api-tenant');
  }

  @Get(['admin/v1/health', 'api/admin/v1/health'])
  getAdminHealth() {
    return this.health.check('counterdesk-api-admin');
  }
}
