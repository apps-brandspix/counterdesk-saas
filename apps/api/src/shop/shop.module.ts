import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Pool } from 'pg';
import { z } from 'zod';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { parseIfMatchVersion, throwVersionConflict } from '../common/http/concurrency.utils.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { TenantDbService } from '../db/tenant-db.service.js';
import { PG_POOL } from '../infra/infra.tokens.js';

const updateTenantSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  business_type_key: z.string().min(2).max(40).optional(),
  card_prefix: z.string().min(1).max(6).optional(),
  country_code: z.string().min(1).max(5).optional(),
  timezone: z.string().min(2).max(64).optional(),
  settings: z
    .object({
      phone: z.string().max(24).optional(),
      address: z.string().max(300).optional(),
      whatsapp_app: z.enum(['whatsapp', 'whatsapp_business']).optional(),
      hide_clinic_notes: z.boolean().optional(),
      billing_profile: z
        .object({
          legal_name: z.string().max(150).optional(),
          address: z.string().max(300).optional(),
          gstin: z.string().max(20).optional(),
        })
        .optional(),
    })
    .optional(),
});

@Injectable()
export class ShopService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(TenantDbService) private readonly db: TenantDbService,
  ) {}

  async getTenant(tenantId: string) {
    const { rows } = await this.pool.query(
      `SELECT t.id, t.name, t.card_prefix, t.country_code, t.timezone, t.currency,
              t.status, t.trial_ends_at, t.settings, t.sample_data_loaded, t.version,
              bt.key AS business_type_key, bt.label AS business_type_label
         FROM tenants t
         JOIN business_types bt ON bt.id = t.business_type_id
        WHERE t.id = $1 AND t.deleted_at IS NULL`,
      [tenantId],
    );
    if (!rows[0]) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }
    return rows[0];
  }

  async updateTenant(params: {
    tenantId: string;
    expectedVersion?: number;
    body: z.infer<typeof updateTenantSchema>;
  }) {
    const currentRes = await this.pool.query<{
      id: string;
      name: string;
      business_type_id: string;
      card_prefix: string;
      country_code: string;
      timezone: string;
      settings: Record<string, unknown>;
      version: number;
    }>(
      `SELECT id, name, business_type_id, card_prefix, country_code, timezone, settings, version
         FROM tenants
        WHERE id = $1 AND deleted_at IS NULL`,
      [params.tenantId],
    );
    const current = currentRes.rows[0];
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }
    if (params.expectedVersion !== undefined && current.version !== params.expectedVersion) {
      throwVersionConflict(current);
    }

    let nextBtId = current.business_type_id;
    let nextPrefix = params.body.card_prefix?.trim().toUpperCase() ?? current.card_prefix;

    if (params.body.business_type_key) {
      const bt = await this.pool.query<{ id: string; card_prefix: string }>(
        'SELECT id, card_prefix FROM business_types WHERE key = $1 AND active = true AND deleted_at IS NULL',
        [params.body.business_type_key],
      );
      if (!bt.rows[0]) {
        throw new BadRequestException({
          code: 'validation_failed',
          message: 'Unknown business type preset',
          fields: { business_type_key: 'invalid' },
        });
      }
      nextBtId = bt.rows[0].id;
      if (!params.body.card_prefix) {
        nextPrefix = bt.rows[0].card_prefix;
      }
    }

    const nextSettings = params.body.settings
      ? { ...current.settings, ...params.body.settings }
      : current.settings;

    const updated = await this.pool.query(
      `UPDATE tenants
          SET name = $1,
              business_type_id = $2,
              card_prefix = $3,
              country_code = $4,
              timezone = $5,
              settings = $6::jsonb,
              version = version + 1
        WHERE id = $7 AND version = $8
        RETURNING id, name, business_type_id, card_prefix, country_code, timezone, currency, status, settings, version`,
      [
        params.body.name?.trim() ?? current.name,
        nextBtId,
        nextPrefix,
        params.body.country_code ?? current.country_code,
        params.body.timezone ?? current.timezone,
        JSON.stringify(nextSettings),
        params.tenantId,
        current.version,
      ],
    );

    if (updated.rowCount === 0) {
      const fresh = await this.getTenant(params.tenantId);
      throwVersionConflict(fresh);
    }

    return updated.rows[0]!;
  }

  async listPresets() {
    const { rows } = await this.pool.query(
      `SELECT id, key, label, practitioner_label, card_label, item_label, issue_label,
              search_hint, card_prefix, services, card_statuses, has_visits, has_warranty
         FROM business_types
        WHERE active = true AND deleted_at IS NULL
        ORDER BY sort_order ASC`,
    );
    return { items: rows };
  }

  async loadSampleData(tenantId: string, userId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const existing = await client.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM customers WHERE is_sample = true AND deleted_at IS NULL',
      );
      if (Number(existing.rows[0]?.count ?? 0) > 0) {
        return { loaded: false, message: 'Sample data already loaded' };
      }

      const tenantMeta = await client.query<{ card_prefix: string }>(
        'SELECT card_prefix FROM tenants WHERE id = $1',
        [tenantId],
      );
      const prefix = tenantMeta.rows[0]?.card_prefix ?? 'SC';

      const cust1 = uuidv7();
      const cust2 = uuidv7();
      await client.query(
        `INSERT INTO customers (id, tenant_id, name, phone_e164, notes, is_sample)
         VALUES
           ($1, $3, 'Sample Customer A', '+919000090001', 'Sample record', true),
           ($2, $3, 'Sample Customer B', '+919000090002', 'Sample record', true)
         ON CONFLICT (tenant_id, phone_e164) WHERE deleted_at IS NULL DO NOTHING`,
        [cust1, cust2, tenantId],
      );

      await client.query(
        `INSERT INTO appointments (id, tenant_id, customer_id, service, starts_at, price_minor, status, is_sample)
         VALUES ($1, $2, $3, 'Sample consultation', now() + interval '2 hours', 50000, 'booked', true)`,
        [uuidv7(), tenantId, cust1],
      );

      const cardNum = await this.db.allocateCardNumber(client, tenantId, prefix);
      const cardId = uuidv7();
      await client.query(
        `INSERT INTO service_cards (id, tenant_id, number, customer_id, item, issue, amount_minor, advance_minor, status, is_sample)
         VALUES ($1, $2, $3, $4, 'Sample item', 'Sample checkup', 120000, 40000, 'working', true)`,
        [cardId, tenantId, cardNum, cust1],
      );
      await client.query(
        `INSERT INTO card_events (id, tenant_id, card_id, type, from_value, to_value, by_user_id)
         VALUES ($1, $2, $3, 'status_change', NULL, 'working', $4)`,
        [uuidv7(), tenantId, cardId, userId],
      );

      return { loaded: true };
    });
  }

  async clearSampleData(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const cards = await client.query(
        'UPDATE service_cards SET deleted_at = now() WHERE is_sample = true AND deleted_at IS NULL',
      );
      const appts = await client.query(
        'UPDATE appointments SET deleted_at = now() WHERE is_sample = true AND deleted_at IS NULL',
      );
      const custs = await client.query(
        'UPDATE customers SET deleted_at = now() WHERE is_sample = true AND deleted_at IS NULL',
      );
      return {
        cleared: true,
        customers_removed: custs.rowCount ?? 0,
        appointments_removed: appts.rowCount ?? 0,
        cards_removed: cards.rowCount ?? 0,
      };
    });
  }

  async exportTenantData(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const customers = await client.query(
        'SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY created_at',
      );
      const appointments = await client.query(
        'SELECT * FROM appointments WHERE deleted_at IS NULL ORDER BY starts_at',
      );
      const cards = await client.query(
        'SELECT * FROM service_cards WHERE deleted_at IS NULL ORDER BY created_at',
      );
      const payments = await client.query('SELECT * FROM card_payments ORDER BY received_at');
      const events = await client.query('SELECT * FROM card_events ORDER BY created_at');
      const templates = await client.query('SELECT * FROM message_templates WHERE deleted_at IS NULL');
      const messages = await client.query('SELECT * FROM message_log ORDER BY created_at');

      return {
        exported_at: new Date().toISOString(),
        tenant_id: tenantId,
        customers: customers.rows,
        appointments: appointments.rows,
        service_cards: cards.rows,
        card_payments: payments.rows,
        card_events: events.rows,
        message_templates: templates.rows,
        message_log: messages.rows,
      };
    });
  }
}

@Controller('api/v1')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class ShopController {
  constructor(@Inject(ShopService) private readonly shop: ShopService) {}

  @Get('tenant')
  @RequireTenantPermission('settings.view')
  getTenant(@Req() req: TenantRequest) {
    return this.shop.getTenant(req.tenantAuth!.tenantId);
  }

  @Patch('tenant')
  @RequireTenantPermission('settings.edit')
  updateTenant(
    @Req() req: TenantRequest,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodValidationPipe(updateTenantSchema)) body: z.infer<typeof updateTenantSchema>,
  ) {
    return this.shop.updateTenant({
      tenantId: req.tenantAuth!.tenantId,
      expectedVersion: parseIfMatchVersion(ifMatch),
      body,
    });
  }

  @Get('presets')
  @RequireTenantPermission('today.view')
  listPresets() {
    return this.shop.listPresets();
  }

  @Post('sample-data')
  @RequireTenantPermission('settings.edit')
  loadSampleData(@Req() req: TenantRequest) {
    return this.shop.loadSampleData(req.tenantAuth!.tenantId, req.tenantAuth!.userId);
  }

  @Delete('sample-data')
  @RequireTenantPermission('settings.edit')
  clearSampleData(@Req() req: TenantRequest) {
    return this.shop.clearSampleData(req.tenantAuth!.tenantId);
  }

  @Get('export')
  @RequireTenantPermission('data.export', { allowWhenSuspended: true })
  exportData(@Req() req: TenantRequest) {
    return this.shop.exportTenantData(req.tenantAuth!.tenantId);
  }
}

@Module({
  controllers: [ShopController],
  providers: [ShopService],
  exports: [ShopService],
})
export class ShopModule {}
