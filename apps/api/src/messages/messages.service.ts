import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  buildWaMeLink,
  computeCardBalance,
  formatMinorCurrency,
  renderMessageTemplate,
  type TemplateVariables,
} from '@counterdesk/contracts/domain';
import type { AccessScope } from '@counterdesk/contracts/permissions';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { TenantDbService } from '../db/tenant-db.service.js';

export type TemplateKey = 'confirm' | 'reminder' | 'status' | 'thanks';

export interface MessagingProvider {
  render(params: {
    template: string;
    vars: TemplateVariables;
    phone: string;
    countryCode: string;
  }): { text: string; link: string };
}

export const MESSAGING_PROVIDER = Symbol('MESSAGING_PROVIDER');

@Injectable()
export class ClickToChatMessagingProvider implements MessagingProvider {
  render(params: {
    template: string;
    vars: TemplateVariables;
    phone: string;
    countryCode: string;
  }) {
    const text = renderMessageTemplate(params.template, params.vars);
    const link = buildWaMeLink(params.phone, text, params.countryCode);
    return { text, link };
  }
}

@Injectable()
export class MessagesService {
  constructor(
    @Inject(TenantDbService) private readonly db: TenantDbService,
    @Inject(MESSAGING_PROVIDER) private readonly provider: MessagingProvider,
  ) {}

  async listTemplates(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const presetRes = await client.query<{ default_templates: Record<string, string> }>(
        `SELECT bt.default_templates
           FROM tenants t
           JOIN business_types bt ON bt.id = t.business_type_id
          WHERE t.id = $1`,
        [tenantId],
      );
      const defaults = presetRes.rows[0]?.default_templates ?? {};

      const customRes = await client.query<{ key: TemplateKey; body: string; updated_at: Date }>(
        `SELECT key, body, updated_at
           FROM message_templates
          WHERE deleted_at IS NULL`,
      );
      const customMap = new Map(customRes.rows.map((r) => [r.key, r]));

      const keys: TemplateKey[] = ['confirm', 'reminder', 'status', 'thanks'];
      return {
        items: keys.map((key) => {
          const custom = customMap.get(key);
          return {
            key,
            body: custom?.body ?? defaults[key] ?? '',
            is_custom: Boolean(custom),
            updated_at: custom?.updated_at ?? null,
          };
        }),
      };
    });
  }

  async upsertTemplate(tenantId: string, key: TemplateKey, body: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const { rows } = await client.query(
        `INSERT INTO message_templates (id, tenant_id, key, body)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (tenant_id, key) WHERE deleted_at IS NULL
         DO UPDATE SET body = EXCLUDED.body, version = message_templates.version + 1
         RETURNING id, key, body, updated_at, version`,
        [uuidv7(), tenantId, key, body.trim()],
      );
      return rows[0]!;
    });
  }

  async resetTemplate(tenantId: string, key: TemplateKey) {
    return this.db.withTenant(tenantId, async (client) => {
      await client.query(
        `UPDATE message_templates SET deleted_at = now() WHERE key = $1 AND deleted_at IS NULL`,
        [key],
      );
      return { reset: true, key };
    });
  }

  async renderForRecord(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    templateKey: TemplateKey;
    refType: 'appointment' | 'service_card';
    refId: string;
    customText?: string;
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      const tenantRes = await client.query<{
        name: string;
        country_code: string;
        timezone: string;
        currency: string;
        settings: { phone?: string };
        card_statuses: Array<{ key: string; label: string }>;
        default_templates: Record<string, string>;
      }>(
        `SELECT t.name, t.country_code, t.timezone, t.currency, t.settings,
                bt.card_statuses, bt.default_templates
           FROM tenants t
           JOIN business_types bt ON bt.id = t.business_type_id
          WHERE t.id = $1`,
        [params.tenantId],
      );
      const tenant = tenantRes.rows[0]!;

      const tplRes = await client.query<{ body: string }>(
        'SELECT body FROM message_templates WHERE key = $1 AND deleted_at IS NULL',
        [params.templateKey],
      );
      const templateBody =
        params.customText ??
        tplRes.rows[0]?.body ??
        tenant.default_templates[params.templateKey] ??
        '';

      let customerPhone = '';
      let customerId = '';
      let vars: TemplateVariables = {
        shop: tenant.name,
        shop_phone: tenant.settings?.phone ?? '',
      };

      if (params.refType === 'appointment') {
        const apptRes = await client.query<{
          customer_id: string;
          customer_name: string;
          phone_e164: string;
          practitioner_user_id: string | null;
          practitioner_name: string | null;
          service: string;
          starts_at: Date;
          price_minor: string;
          status: string;
        }>(
          `SELECT a.customer_id, c.name AS customer_name, c.phone_e164,
                  a.practitioner_user_id, u.name AS practitioner_name,
                  a.service, a.starts_at, a.price_minor::bigint, a.status
             FROM appointments a
             JOIN customers c ON c.id = a.customer_id
             LEFT JOIN users u ON u.id = a.practitioner_user_id
            WHERE a.id = $1 AND a.deleted_at IS NULL`,
          [params.refId],
        );
        const appt = apptRes.rows[0];
        if (!appt || (params.scope === 'own' && appt.practitioner_user_id !== params.userId)) {
          throw new NotFoundException({ code: 'not_found', message: 'Appointment not found' });
        }
        customerId = appt.customer_id;
        customerPhone = appt.phone_e164;

        const dateFmt = new Intl.DateTimeFormat('en-IN', {
          timeZone: tenant.timezone,
          day: 'numeric',
          month: 'short',
        }).format(appt.starts_at);
        const timeFmt = new Intl.DateTimeFormat('en-IN', {
          timeZone: tenant.timezone,
          hour: 'numeric',
          minute: '2-digit',
        }).format(appt.starts_at);

        vars = {
          ...vars,
          name: appt.customer_name,
          service: appt.service,
          date: dateFmt,
          time: timeFmt,
          staff: appt.practitioner_name ?? '',
          status: appt.status,
          amount: formatMinorCurrency(Number(appt.price_minor), tenant.currency),
        };
      } else {
        const cardRes = await client.query<{
          customer_id: string;
          customer_name: string;
          phone_e164: string;
          practitioner_user_id: string | null;
          practitioner_name: string | null;
          number: string;
          item: string;
          status: string;
          amount_minor: string;
          advance_minor: string;
          due_on: Date | null;
        }>(
          `SELECT sc.customer_id, c.name AS customer_name, c.phone_e164,
                  sc.practitioner_user_id, u.name AS practitioner_name,
                  sc.number, sc.item, sc.status, sc.amount_minor::bigint,
                  sc.advance_minor::bigint, sc.due_on
             FROM service_cards sc
             JOIN customers c ON c.id = sc.customer_id
             LEFT JOIN users u ON u.id = sc.practitioner_user_id
            WHERE sc.id = $1 AND sc.deleted_at IS NULL`,
          [params.refId],
        );
        const card = cardRes.rows[0];
        if (!card || (params.scope === 'own' && card.practitioner_user_id !== params.userId)) {
          throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
        }
        customerId = card.customer_id;
        customerPhone = card.phone_e164;

        const statusLabel =
          tenant.card_statuses.find((s) => s.key === card.status)?.label ?? card.status;
        const amountMinor = Number(card.amount_minor);
        const balanceMinor = computeCardBalance(amountMinor, Number(card.advance_minor));

        vars = {
          ...vars,
          name: card.customer_name,
          staff: card.practitioner_name ?? '',
          card: card.number,
          item: card.item,
          status: statusLabel,
          amount: formatMinorCurrency(amountMinor, tenant.currency),
          balance: formatMinorCurrency(balanceMinor, tenant.currency),
          due: card.due_on ? card.due_on.toISOString().slice(0, 10) : '',
        };
      }

      const rendered = this.provider.render({
        template: templateBody,
        vars,
        phone: customerPhone,
        countryCode: tenant.country_code,
      });

      return {
        customer_id: customerId,
        text: rendered.text,
        link: rendered.link,
      };
    });
  }

  async logOpened(params: {
    tenantId: string;
    userId: string;
    scope: AccessScope;
    refType: 'appointment' | 'service_card';
    refId: string;
    templateKey: TemplateKey;
    body: string;
  }) {
    return this.db.withTenant(params.tenantId, async (client) => {
      let customerId: string;
      if (params.refType === 'appointment') {
        const res = await client.query<{ customer_id: string; practitioner_user_id: string | null }>(
          `UPDATE appointments
              SET reminder_opened_at = CASE WHEN $2 = 'reminder' THEN now() ELSE reminder_opened_at END,
                  version = version + 1
            WHERE id = $1 AND deleted_at IS NULL AND ($3 = 'all' OR practitioner_user_id = $4)
            RETURNING customer_id, practitioner_user_id`,
          [params.refId, params.templateKey, params.scope, params.userId],
        );
        if (!res.rows[0]) {
          throw new NotFoundException({ code: 'not_found', message: 'Appointment not found' });
        }
        customerId = res.rows[0].customer_id;
      } else {
        const res = await client.query<{ customer_id: string; practitioner_user_id: string | null }>(
          `UPDATE service_cards
              SET notify_opened_at = now(),
                  version = version + 1
            WHERE id = $1 AND deleted_at IS NULL AND ($2 = 'all' OR practitioner_user_id = $3)
            RETURNING customer_id, practitioner_user_id`,
          [params.refId, params.scope, params.userId],
        );
        if (!res.rows[0]) {
          throw new NotFoundException({ code: 'not_found', message: 'Service card not found' });
        }
        customerId = res.rows[0].customer_id;
      }

      const { rows } = await client.query(
        `INSERT INTO message_log (
          id, tenant_id, customer_id, ref_type, ref_id, template_key, body, channel, opened_at, by_user_id, delivery_status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'click_to_chat', now(), $8, 'opened')
        RETURNING id, ref_type, ref_id, template_key, channel, delivery_status, opened_at`,
        [
          uuidv7(),
          params.tenantId,
          customerId,
          params.refType,
          params.refId,
          params.templateKey,
          params.body,
          params.userId,
        ],
      );

      return rows[0]!;
    });
  }
}
