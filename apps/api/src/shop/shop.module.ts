import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Db } from 'mongodb';
import { z } from 'zod';
import { TenantAuthGuard, type TenantAuthContext, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { normalizePhoneE164 } from '../common/crypto/crypto.utils.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type BusinessTypeDoc,
  type CustomerDoc,
  type ServiceCardDoc,
  type TenantDoc,
} from '../db/collections.js';
import { NumberSequenceRepository, TenantRepositoryFactory } from '../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../infra/infra.tokens.js';

const updateShopSchema = z.object({
  business_name: z.string().min(2).max(120).optional(),
  business_type_key: z.enum(['repair', 'clinic', 'parlour', 'other']).optional(),
  country_code: z.string().min(1).max(5).optional(),
  timezone: z.string().min(1).max(80).optional(),
  currency: z.string().min(3).max(5).optional(),
  phone: z.string().max(20).nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  whatsapp_app: z.enum(['whatsapp', 'whatsapp_business']).optional(),
});

@Injectable()
export class ShopService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
    @Inject(NumberSequenceRepository) private readonly sequences: NumberSequenceRepository,
  ) {}

  async getShop(tenantId: string) {
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: tenantId, deleted_at: null });
    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Workspace not found' });
    }
    const businessTypes = await this.db
      .collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES)
      .find({})
      .toArray();
    return {
      shop: {
        id: tenant._id,
        business_name: tenant.business_name,
        business_type_key: tenant.business_type_key,
        card_prefix: tenant.card_prefix,
        country_code: tenant.country_code,
        timezone: tenant.timezone,
        currency: tenant.currency,
        phone: tenant.phone,
        address: tenant.address,
        whatsapp_app: tenant.whatsapp_app,
        status: tenant.status,
        version: tenant.version,
      },
      business_types: businessTypes,
    };
  }

  async updateShop(tenantId: string, body: z.infer<typeof updateShopSchema>) {
    const col = this.db.collection<TenantDoc>(COLLECTIONS.TENANTS);
    const current = await col.findOne({ _id: tenantId, deleted_at: null });
    if (!current) {
      throw new NotFoundException({ code: 'not_found', message: 'Workspace not found' });
    }

    const updates: Partial<TenantDoc> = { updated_at: new Date() };
    if (body.business_name !== undefined) updates.business_name = body.business_name.trim();
    if (body.country_code !== undefined) updates.country_code = body.country_code.trim();
    if (body.timezone !== undefined) updates.timezone = body.timezone.trim();
    if (body.currency !== undefined) updates.currency = body.currency.trim();
    if (body.address !== undefined) updates.address = body.address?.trim() ?? null;
    if (body.whatsapp_app !== undefined) updates.whatsapp_app = body.whatsapp_app;

    if (body.phone !== undefined) {
      if (body.phone === null || body.phone.trim() === '') {
        updates.phone = null;
      } else {
        try {
          updates.phone = normalizePhoneE164(
            body.phone,
            body.country_code ?? current.country_code,
          );
        } catch {
          throw new BadRequestException({ code: 'validation_failed', message: 'Invalid phone' });
        }
      }
    }

    if (body.business_type_key !== undefined) {
      const bt = await this.db
        .collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES)
        .findOne({ key: body.business_type_key });
      if (bt) {
        updates.business_type_key = bt.key;
        updates.card_prefix = bt.card_prefix;
      }
    }

    const updated = await col.findOneAndUpdate(
      { _id: tenantId, deleted_at: null },
      { $set: updates, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );

    return {
      id: updated!._id,
      business_name: updated!.business_name,
      business_type_key: updated!.business_type_key,
      card_prefix: updated!.card_prefix,
      country_code: updated!.country_code,
      timezone: updated!.timezone,
      currency: updated!.currency,
      phone: updated!.phone,
      address: updated!.address,
      whatsapp_app: updated!.whatsapp_app,
      version: updated!.version,
    };
  }

  async loadSampleData(auth: TenantAuthContext) {
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: auth.tenantId, deleted_at: null });
    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Workspace not found' });
    }

    const customersRepo = this.repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);

    const existingSample = await customersRepo.findOne(auth.tenantId, { is_sample: true });
    if (existingSample) {
      return { loaded: true, already_loaded: true };
    }

    const now = new Date();
    const custId = uuidv7();
    const samplePhone = normalizePhoneE164('9900010001', tenant.country_code);
    await customersRepo.insertOne(auth.tenantId, {
      _id: custId,
      name: 'Sample Customer',
      phone: samplePhone,
      email: null,
      notes: 'Sample record',
      is_sample: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    await apptsRepo.insertOne(auth.tenantId, {
      _id: uuidv7(),
      customer_id: custId,
      practitioner_id: auth.userId,
      service: 'Sample Service',
      scheduled_at: now,
      status: 'booked',
      expected_charge_minor: 50000,
      notes: 'Sample record',
      reminder_opened_at: null,
      is_sample: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    const { cardNumber } = await this.sequences.allocateNext(auth.tenantId, tenant.card_prefix);
    await cardsRepo.insertOne(auth.tenantId, {
      _id: uuidv7(),
      customer_id: custId,
      practitioner_id: auth.userId,
      card_number: cardNumber,
      item: 'Sample Item',
      issue: 'Sample checkup',
      status: 'new',
      total_minor: 50000,
      advance_minor: 10000,
      balance_minor: 40000,
      due_date: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
      warranty_days: 30,
      visits_total: null,
      visits_used: null,
      message_opened_at: null,
      is_sample: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });

    return { loaded: true, already_loaded: false };
  }

  async clearSampleData(tenantId: string) {
    const customersRepo = this.repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);

    const sampleCustomers = await customersRepo.findMany(tenantId, { is_sample: true });
    const sampleAppts = await apptsRepo.findMany(tenantId, { is_sample: true });
    const sampleCards = await cardsRepo.findMany(tenantId, { is_sample: true });

    for (const c of sampleCustomers) {
      await customersRepo.softDeleteWithVersion(tenantId, c._id, c.version);
    }
    for (const a of sampleAppts) {
      await apptsRepo.softDeleteWithVersion(tenantId, a._id, a.version);
    }
    for (const card of sampleCards) {
      await cardsRepo.softDeleteWithVersion(tenantId, card._id, card.version);
    }

    return { cleared: true };
  }

  async exportData(tenantId: string) {
    const customersRepo = this.repoFactory.forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS);
    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);

    const [customers, appointments, cards] = await Promise.all([
      customersRepo.findMany(tenantId, {}),
      apptsRepo.findMany(tenantId, {}),
      cardsRepo.findMany(tenantId, {}),
    ]);

    return {
      exported_at: new Date().toISOString(),
      customers,
      appointments,
      service_cards: cards,
    };
  }
}

@Controller('api/v1/shop')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class ShopController {
  constructor(@Inject(ShopService) private readonly shop: ShopService) {}

  @Get()
  @RequireTenantPermission('settings.view')
  getShop(@Req() req: TenantRequest) {
    return this.shop.getShop(req.tenantAuth!.tenantId);
  }

  @Patch()
  @RequireTenantPermission('settings.edit')
  updateShop(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(updateShopSchema)) body: z.infer<typeof updateShopSchema>,
  ) {
    return this.shop.updateShop(req.tenantAuth!.tenantId, body);
  }

  @Post('sample-data')
  @HttpCode(200)
  @RequireTenantPermission('settings.edit')
  loadSampleData(@Req() req: TenantRequest) {
    return this.shop.loadSampleData(req.tenantAuth!);
  }

  @Delete('sample-data')
  @RequireTenantPermission('settings.edit')
  clearSampleData(@Req() req: TenantRequest) {
    return this.shop.clearSampleData(req.tenantAuth!.tenantId);
  }

  @Get('export')
  @RequireTenantPermission('data.export')
  exportData(@Req() req: TenantRequest) {
    return this.shop.exportData(req.tenantAuth!.tenantId);
  }
}

@Module({
  controllers: [ShopController],
  providers: [ShopService],
})
export class ShopModule {}
