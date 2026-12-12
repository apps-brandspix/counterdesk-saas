import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { canTenant } from '@counterdesk/contracts/permissions';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { TenantDbService } from '../db/tenant-db.service.js';

const registerDeviceSchema = z.object({
  platform: z.enum(['web', 'android', 'ios']),
  push_token: z.string().min(8).max(512),
});

@Injectable()
export class SyncService {
  constructor(@Inject(TenantDbService) private readonly db: TenantDbService) {}

  async registerDevice(params: {
    tenantId: string;
    userId: string;
    platform: 'web' | 'android' | 'ios';
    pushToken: string;
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const { rows } = await client.query(
        `INSERT INTO devices (id, tenant_id, user_id, platform, push_token, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (tenant_id, push_token) WHERE deleted_at IS NULL
         DO UPDATE SET user_id = EXCLUDED.user_id, last_seen_at = now()
         RETURNING id, platform, last_seen_at`,
        [uuidv7(), params.tenantId, params.userId, params.platform, params.pushToken],
      );
      return rows[0]!;
    });
  }

  async deleteDevice(tenantId: string, userId: string, deviceId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE devices SET deleted_at = now()
          WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
          RETURNING id`,
        [deviceId, userId],
      );
      if (res.rowCount === 0) {
        throw new NotFoundException({ code: 'not_found', message: 'Device not found' });
      }
      return { deleted: true };
    });
  }

  async getDelta(params: {
    tenantId: string;
    userId: string;
    canViewCustomers: boolean;
    ownOnly: boolean;
    cursor?: string;
  }) {
    const since = params.cursor ? new Date(params.cursor) : new Date(0);
    if (Number.isNaN(since.getTime())) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Invalid sync cursor timestamp',
        fields: { cursor: 'invalid' },
      });
    }

    return this.db.withTenant(params.tenantId, async (client) => {
      const customers = params.canViewCustomers
        ? (
            await client.query(
              `SELECT id, name, phone_e164, notes, updated_at, deleted_at, version
                 FROM customers
                WHERE updated_at > $1::timestamptz
                ORDER BY updated_at ASC
                LIMIT 500`,
              [since.toISOString()],
            )
          ).rows
        : [];

      const apptFilter = params.ownOnly ? 'AND practitioner_user_id = $2' : '';
      const apptParams = params.ownOnly
        ? [since.toISOString(), params.userId]
        : [since.toISOString()];
      const appointments = (
        await client.query(
          `SELECT id, customer_id, practitioner_user_id, service, starts_at, price_minor::bigint,
                  status, notes, reminder_opened_at, updated_at, deleted_at, version
             FROM appointments
            WHERE updated_at > $1::timestamptz ${apptFilter}
            ORDER BY updated_at ASC
            LIMIT 500`,
          apptParams,
        )
      ).rows;

      const cards = (
        await client.query(
          `SELECT id, number, customer_id, practitioner_user_id, item, amount_minor::bigint,
                  advance_minor::bigint, status, opened_on, due_on, visits_total, visits_used,
                  warranty_days, notify_opened_at, updated_at, deleted_at, version
             FROM service_cards
            WHERE updated_at > $1::timestamptz ${apptFilter}
            ORDER BY updated_at ASC
            LIMIT 500`,
          apptParams,
        )
      ).rows;

      return {
        next_cursor: new Date().toISOString(),
        customers,
        appointments,
        service_cards: cards,
      };
    });
  }
}

@Controller('api/v1')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class SyncController {
  constructor(@Inject(SyncService) private readonly sync: SyncService) {}

  @Post('devices')
  @RequireTenantPermission('today.view')
  registerDevice(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(registerDeviceSchema)) body: z.infer<typeof registerDeviceSchema>,
  ) {
    return this.sync.registerDevice({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      platform: body.platform,
      pushToken: body.push_token,
    });
  }

  @Delete('devices/:id')
  @RequireTenantPermission('today.view')
  deleteDevice(@Req() req: TenantRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.sync.deleteDevice(req.tenantAuth!.tenantId, req.tenantAuth!.userId, id);
  }

  @Get('sync')
  @RequireTenantPermission('today.view')
  getSyncDelta(@Req() req: TenantRequest, @Query('cursor') cursor?: string) {
    const role = req.tenantAuth!.role;
    return this.sync.getDelta({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      canViewCustomers: canTenant(role, 'customers.view'),
      ownOnly: role === 'practitioner',
      cursor,
    });
  }
}

@Module({
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
