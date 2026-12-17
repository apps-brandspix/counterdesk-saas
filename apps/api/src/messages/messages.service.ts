import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Db } from 'mongodb';
import type { TenantAuthContext } from '../auth/guards/tenant-auth.guard.js';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type BusinessTypeDoc,
  type CustomerDoc,
  type MessageLogDoc,
  type MessageTemplateDoc,
  type ServiceCardDoc,
  type TemplateKey,
  type TenantDoc,
  type UserDoc,
} from '../db/collections.js';
import { TenantRepositoryFactory } from '../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import { maskPhone } from '../common/logging/pii-mask.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';

export interface MessagingProvider {
  buildClickToChatUrl(phone: string, text: string, defaultCountryCode?: string): string;
}

export function formatWhatsAppDigits(rawPhone: string, defaultCountryCode = '91'): string {
  let digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length === 10) {
    digits = `${defaultCountryCode}${digits}`;
  }
  return digits;
}

export function buildWhatsAppLink(
  rawPhone: string,
  text: string,
  defaultCountryCode = '91',
): string {
  const digits = formatWhatsAppDigits(rawPhone, defaultCountryCode);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function formatMoney(minor: number, currency: string): string {
  const major = (minor / 100).toFixed(2);
  return currency === 'INR' ? `₹${major}` : `${currency} ${major}`;
}

@Injectable()
export class MessagesService implements MessagingProvider {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
  ) {}

  buildClickToChatUrl(phone: string, text: string, defaultCountryCode = '91'): string {
    return buildWhatsAppLink(phone, text, defaultCountryCode);
  }

  private templatesRepo() {
    return this.repoFactory.forCollection<MessageTemplateDoc>(COLLECTIONS.MESSAGE_TEMPLATES);
  }

  private logRepo() {
    return this.repoFactory.forAppendOnly<MessageLogDoc>(COLLECTIONS.MESSAGE_LOG);
  }

  async listTemplates(tenantId: string) {
    const items = await this.templatesRepo().findMany(tenantId, {}, { includeDeleted: true });
    return {
      items: items.map((t) => ({
        key: t.key,
        body: t.body,
        updated_at: t.updated_at.toISOString(),
        version: t.version,
      })),
    };
  }

  async updateTemplate(tenantId: string, key: TemplateKey, body: string) {
    const existing = await this.templatesRepo().findOne(
      tenantId,
      { key },
      { includeDeleted: true },
    );
    const now = new Date();
    if (!existing) {
      const created = await this.templatesRepo().insertOne(tenantId, {
        _id: uuidv7(),
        key,
        body: body.trim(),
        created_at: now,
        updated_at: now,
        version: 1,
      });
      return {
        key: created.key,
        body: created.body,
        updated_at: created.updated_at.toISOString(),
        version: created.version,
      };
    }

    const updated = await this.db
      .collection<MessageTemplateDoc>(COLLECTIONS.MESSAGE_TEMPLATES)
      .findOneAndUpdate(
        { _id: existing._id, tenantId },
        { $set: { body: body.trim(), updated_at: now }, $inc: { version: 1 } },
        { returnDocument: 'after' },
      );

    return {
      key: updated!.key,
      body: updated!.body,
      updated_at: updated!.updated_at.toISOString(),
      version: updated!.version,
    };
  }

  async renderMessage(
    auth: TenantAuthContext,
    params: {
      template_key: TemplateKey;
      customer_id?: string;
      appointment_id?: string;
      card_id?: string;
      ref_type?: 'appointment' | 'service_card';
      ref_id?: string;
    },
  ) {
    const resolvedAppointmentId =
      params.appointment_id ?? (params.ref_type === 'appointment' ? params.ref_id : undefined);
    const resolvedCardId =
      params.card_id ?? (params.ref_type === 'service_card' ? params.ref_id : undefined);

    const appointment = resolvedAppointmentId
      ? await this.repoFactory
          .forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS)
          .findById(auth.tenantId, resolvedAppointmentId)
      : null;

    const card = resolvedCardId
      ? await this.repoFactory
          .forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS)
          .findById(auth.tenantId, resolvedCardId)
      : null;

    const resolvedCustomerId =
      params.customer_id ?? appointment?.customer_id ?? card?.customer_id;

    const [tenant, customer, template] = await Promise.all([
      this.db
        .collection<TenantDoc>(COLLECTIONS.TENANTS)
        .findOne({ _id: auth.tenantId, deleted_at: null }),
      resolvedCustomerId
        ? this.repoFactory
            .forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS)
            .findById(auth.tenantId, resolvedCustomerId)
        : Promise.resolve(null),
      this.templatesRepo().findOne(
        auth.tenantId,
        { key: params.template_key },
        { includeDeleted: true },
      ),
    ]);

    if (!tenant || !customer) {
      throw new NotFoundException({ code: 'not_found', message: 'Customer or shop not found' });
    }

    const bt = await this.db
      .collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES)
      .findOne({ key: tenant.business_type_key as BusinessTypeDoc['key'] });

    const practitionerId = appointment?.practitioner_id ?? card?.practitioner_id ?? null;
    const staffUser = practitionerId
      ? await this.db.collection<UserDoc>(COLLECTIONS.USERS).findOne({ _id: practitionerId })
      : null;

    const dateFmt = appointment
      ? new Intl.DateTimeFormat('en-IN', {
          timeZone: tenant.timezone,
          day: '2-digit',
          month: 'short',
        }).format(appointment.scheduled_at)
      : '';
    const timeFmt = appointment
      ? new Intl.DateTimeFormat('en-IN', {
          timeZone: tenant.timezone,
          hour: '2-digit',
          minute: '2-digit',
        }).format(appointment.scheduled_at)
      : '';

    const statusLabel =
      bt?.card_statuses.find((s) => s.key === card?.status)?.label ?? card?.status ?? '';

    const replacements: Record<string, string> = {
      '{name}': customer.name,
      '{shop}': tenant.business_name,
      '{shop_phone}': tenant.phone ?? '',
      '{service}': appointment?.service ?? '',
      '{date}': dateFmt,
      '{time}': timeFmt,
      '{staff}': staffUser?.name ?? bt?.practitioner_label ?? 'Staff',
      '{card}': card?.card_number ?? bt?.card_label ?? '',
      '{item}': card?.item ?? '',
      '{status}': statusLabel,
      '{amount}': card ? formatMoney(card.total_minor, tenant.currency) : '',
      '{balance}': card ? formatMoney(card.balance_minor, tenant.currency) : '',
      '{due}': card?.due_date
        ? new Intl.DateTimeFormat('en-IN', { timeZone: tenant.timezone }).format(card.due_date)
        : '',
    };

    let text = template?.body ?? bt?.default_templates[params.template_key] ?? '';
    for (const [token, val] of Object.entries(replacements)) {
      text = text.split(token).join(val);
    }

    const link = this.buildClickToChatUrl(customer.phone, text, tenant.country_code);
    return {
      text,
      link,
      wa_link: link,
    };
  }

  async logOpened(
    auth: TenantAuthContext,
    body: {
      customer_id?: string;
      template_key: TemplateKey | 'custom';
      appointment_id?: string;
      card_id?: string;
      ref_type?: 'appointment' | 'service_card';
      ref_id?: string;
      body?: string;
    },
  ) {
    const resolvedAppointmentId =
      body.appointment_id ?? (body.ref_type === 'appointment' ? body.ref_id : undefined);
    const resolvedCardId =
      body.card_id ?? (body.ref_type === 'service_card' ? body.ref_id : undefined);

    let resolvedCustomerId = body.customer_id;
    if (!resolvedCustomerId && resolvedAppointmentId) {
      const a = await this.repoFactory
        .forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS)
        .findById(auth.tenantId, resolvedAppointmentId);
      resolvedCustomerId = a?.customer_id;
    }
    if (!resolvedCustomerId && resolvedCardId) {
      const c = await this.repoFactory
        .forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS)
        .findById(auth.tenantId, resolvedCardId);
      resolvedCustomerId = c?.customer_id;
    }

    const customer = resolvedCustomerId
      ? await this.repoFactory
          .forCollection<CustomerDoc>(COLLECTIONS.CUSTOMERS)
          .findById(auth.tenantId, resolvedCustomerId)
      : null;
    if (!customer) {
      throw new NotFoundException({ code: 'not_found', message: 'Customer not found' });
    }

    const now = new Date();
    const doc = await this.logRepo().insertOne(auth.tenantId, {
      _id: uuidv7(),
      customer_id: customer._id,
      appointment_id: resolvedAppointmentId ?? null,
      card_id: resolvedCardId ?? null,
      template_key: body.template_key,
      channel: 'whatsapp',
      destination_masked: maskPhone(customer.phone),
      opened_by: auth.userId,
      created_at: now,
    });

    if (resolvedAppointmentId) {
      const apptRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
      const appt = await apptRepo.findById(auth.tenantId, resolvedAppointmentId);
      if (appt) {
        await apptRepo.updateWithVersion(auth.tenantId, appt._id, appt.version, {
          reminder_opened_at: now,
        });
      }
    }

    if (resolvedCardId) {
      const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);
      const card = await cardsRepo.findById(auth.tenantId, resolvedCardId);
      if (card) {
        await cardsRepo.updateWithVersion(auth.tenantId, card._id, card.version, {
          message_opened_at: now,
        });
      }
    }

    return {
      id: doc._id,
      customer_id: doc.customer_id,
      appointment_id: doc.appointment_id,
      card_id: doc.card_id,
      template_key: doc.template_key,
      channel: doc.channel,
      destination_masked: doc.destination_masked,
      created_at: doc.created_at.toISOString(),
    };
  }

  async listLog(tenantId: string) {
    const items = await this.logRepo().findMany(
      tenantId,
      {},
      { sort: { created_at: -1 }, limit: 100 },
    );
    return {
      items: items.map((doc) => ({
        id: doc._id,
        customer_id: doc.customer_id,
        appointment_id: doc.appointment_id,
        card_id: doc.card_id,
        template_key: doc.template_key,
        channel: doc.channel,
        destination_masked: doc.destination_masked,
        created_at: doc.created_at.toISOString(),
      })),
    };
  }
}
