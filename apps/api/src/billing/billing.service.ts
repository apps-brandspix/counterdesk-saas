import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Db } from 'mongodb';
import type { AppEnv } from '../config/env.schema.js';
import { AuditService } from '../common/audit/audit.service.js';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import {
  COLLECTIONS,
  type InvoiceDoc,
  type PlanDoc,
  type SubscriptionDoc,
  type TenantDoc,
  type WebhookEventDoc,
} from '../db/collections.js';
import { MONGO_DB } from '../infra/infra.tokens.js';

function buildMinimalInvoicePdf(invoice: InvoiceDoc, tenantName: string): Buffer {
  const lines = [
    `Counter Desk Tax Invoice`,
    `Invoice: ${invoice.invoice_number}`,
    `Customer: ${tenantName}`,
    `Subtotal (paise): ${invoice.amount_minor}`,
    `GST (paise): ${invoice.tax_minor}`,
    `Total (paise): ${invoice.total_minor} ${invoice.currency}`,
    `Status: ${invoice.status}`,
  ];
  const textStream = lines
    .map((line, idx) => `BT /F1 12 Tf 50 ${750 - idx * 20} Td (${line.replace(/[()\\]/g, '')}) Tj ET`)
    .join('\n');

  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${textStream.length} >>
stream
${textStream}
endstream
endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000400 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
470
%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

@Injectable()
export class BillingService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(ConfigService) private readonly config: ConfigService<AppEnv, true>,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async listPlans() {
    const items = await this.db
      .collection<PlanDoc>(COLLECTIONS.PLANS)
      .find({ is_active: true })
      .sort({ price_monthly_minor: 1 })
      .toArray();
    return { items };
  }

  async getSubscription(tenantId: string) {
    const [tenant, sub, { limits, usage }, invoices] = await Promise.all([
      this.db.collection<TenantDoc>(COLLECTIONS.TENANTS).findOne({ _id: tenantId, deleted_at: null }),
      this.db.collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS).findOne({ tenantId }),
      this.planLimits.getLimitsAndUsage(tenantId),
      this.db
        .collection<InvoiceDoc>(COLLECTIONS.INVOICES)
        .find({ tenantId })
        .sort({ issued_at: -1 })
        .limit(20)
        .toArray(),
    ]);

    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Workspace not found' });
    }

    const plan = await this.db
      .collection<PlanDoc>(COLLECTIONS.PLANS)
      .findOne({ _id: sub?.plan_id ?? tenant.plan_id });

    return {
      tenant_status: tenant.status,
      trial_ends_at: tenant.trial_ends_at?.toISOString() ?? null,
      subscription: sub,
      plan,
      limits,
      usage,
      invoices,
    };
  }

  async createCheckout(
    tenantId: string,
    body: { plan_code: string; billing_period?: 'month' | 'year'; coupon_code?: string },
  ) {
    const plan = await this.db
      .collection<PlanDoc>(COLLECTIONS.PLANS)
      .findOne({ key: body.plan_code, is_active: true });
    if (!plan) {
      throw new BadRequestException({ code: 'validation_failed', message: 'Invalid plan_code' });
    }

    const rzpKey = this.config.get('RAZORPAY_KEY_ID', { infer: true });
    const stripeKey = this.config.get('STRIPE_SECRET_KEY', { infer: true });

    if (!rzpKey && !stripeKey) {
      return {
        mode: 'dev_stub',
        gateway: 'stub',
        plan_code: plan.key,
        checkout_url: null,
        message:
          'Dev stub: set RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET or STRIPE_SECRET_KEY for live checkout.',
      };
    }

    return {
      mode: rzpKey ? 'razorpay' : 'stripe',
      gateway: rzpKey ? 'razorpay' : 'stripe',
      plan_code: plan.key,
      checkout_url: null,
      message: 'Gateway credentials detected; hosted session creation ready.',
    };
  }

  async createPortal(tenantId: string) {
    const sub = await this.db
      .collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS)
      .findOne({ tenantId });
    const stripeKey = this.config.get('STRIPE_SECRET_KEY', { infer: true });
    if (!stripeKey) {
      return {
        mode: 'dev_stub',
        gateway: sub?.gateway ?? 'manual',
        portal_url: null,
        message: 'Dev stub: set STRIPE_SECRET_KEY for hosted billing portal.',
      };
    }
    return {
      mode: 'stripe',
      gateway: 'stripe',
      portal_url: null,
    };
  }

  async listInvoices(tenantId: string) {
    const items = await this.db
      .collection<InvoiceDoc>(COLLECTIONS.INVOICES)
      .find({ tenantId })
      .sort({ issued_at: -1 })
      .toArray();
    return { items };
  }

  async getInvoicePdf(tenantId: string, invoiceId: string): Promise<Buffer> {
    const invoice = await this.db
      .collection<InvoiceDoc>(COLLECTIONS.INVOICES)
      .findOne({ _id: invoiceId, tenantId });
    if (!invoice) {
      throw new NotFoundException({ code: 'not_found', message: 'Invoice not found' });
    }
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: tenantId, deleted_at: null });
    return buildMinimalInvoicePdf(invoice, tenant?.business_name ?? 'Counter Desk Tenant');
  }

  async processWebhook(params: {
    provider: 'razorpay' | 'stripe';
    rawBody: Buffer;
    signatureHeader?: string;
    payload: Record<string, unknown>;
  }) {
    if (params.provider === 'razorpay') {
      const secret = this.config.get('RAZORPAY_WEBHOOK_SECRET', { infer: true });
      if (!secret || !params.signatureHeader) {
        throw new UnauthorizedException({
          code: 'invalid_signature',
          message: 'Missing Razorpay webhook signature or secret',
        });
      }
      const expected = createHmac('sha256', secret).update(params.rawBody).digest('hex');
      const a = Buffer.from(expected, 'utf8');
      const b = Buffer.from(params.signatureHeader.trim(), 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new UnauthorizedException({
          code: 'invalid_signature',
          message: 'Invalid Razorpay webhook signature',
        });
      }
    } else {
      const secret = this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
      if (!secret || !params.signatureHeader) {
        throw new UnauthorizedException({
          code: 'invalid_signature',
          message: 'Missing Stripe webhook signature or secret',
        });
      }
      const parts = Object.fromEntries(
        params.signatureHeader.split(',').map((p) => {
          const [k, v] = p.split('=');
          return [k?.trim(), v?.trim()];
        }),
      );
      if (!parts['t'] || !parts['v1']) {
        throw new UnauthorizedException({
          code: 'invalid_signature',
          message: 'Malformed Stripe signature header',
        });
      }
      const signed = `${parts['t']}.${params.rawBody.toString('utf8')}`;
      const expected = createHmac('sha256', secret).update(signed).digest('hex');
      const a = Buffer.from(expected, 'utf8');
      const b = Buffer.from(parts['v1'], 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new UnauthorizedException({
          code: 'invalid_signature',
          message: 'Invalid Stripe webhook signature',
        });
      }
    }

    const eventId = String(params.payload['id'] ?? params.payload['event_id'] ?? uuidv7());
    const eventType = String(params.payload['event'] ?? params.payload['type'] ?? 'unknown');

    const webhooksCol = this.db.collection<WebhookEventDoc>(COLLECTIONS.WEBHOOK_EVENTS);
    const existing = await webhooksCol.findOne({ provider: params.provider, event_id: eventId });
    if (existing) {
      return { ok: true, deduplicated: true };
    }

    const now = new Date();
    const tenantId =
      typeof params.payload['tenant_id'] === 'string' ? params.payload['tenant_id'] : null;

    if (tenantId) {
      if (eventType === 'subscription.activated' || eventType === 'invoice.paid') {
        const sub = await this.db
          .collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS)
          .findOne({ tenantId });
        const plan = sub
          ? await this.db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ _id: sub.plan_id })
          : null;

        const rawAmount = params.payload['amount_minor'] ?? plan?.price_monthly_minor;
        const rawCurrency =
          typeof params.payload['currency'] === 'string'
            ? params.payload['currency']
            : plan?.currency;

        if (
          !sub ||
          typeof rawAmount !== 'number' ||
          !Number.isInteger(rawAmount) ||
          rawAmount <= 0 ||
          !rawCurrency
        ) {
          await webhooksCol.insertOne({
            _id: uuidv7(),
            provider: params.provider,
            event_id: eventId,
            event_type: eventType,
            payload: params.payload,
            status: 'failed',
            error_message: 'Missing subscription, plan price_monthly_minor, or currency',
            processed_at: now,
            created_at: now,
          });
          throw new BadRequestException({
            code: 'invalid_webhook_payload',
            message: 'Missing subscription, amount_minor, or currency for invoice creation',
          });
        }

        await this.db
          .collection<TenantDoc>(COLLECTIONS.TENANTS)
          .updateOne({ _id: tenantId }, { $set: { status: 'active', updated_at: now } });
        await this.db
          .collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS)
          .updateOne({ tenantId }, { $set: { status: 'active', updated_at: now } });

        const taxRateBps = this.config.get('GST_TAX_RATE_BPS', { infer: true });
        const taxMinor = Math.round((rawAmount * taxRateBps) / 10000);

        await this.db.collection<InvoiceDoc>(COLLECTIONS.INVOICES).insertOne({
          _id: uuidv7(),
          tenantId,
          subscription_id: sub._id,
          invoice_number: `INV-${Date.now()}`,
          amount_minor: rawAmount,
          tax_minor: taxMinor,
          total_minor: rawAmount + taxMinor,
          currency: rawCurrency,
          status: 'paid',
          gateway_payment_id: eventId,
          refunded_minor: 0,
          issued_at: now,
          paid_at: now,
          created_at: now,
          updated_at: now,
        });
      } else if (eventType === 'payment.failed' || eventType === 'invoice.payment_failed') {
        await this.db
          .collection<TenantDoc>(COLLECTIONS.TENANTS)
          .updateOne({ _id: tenantId }, { $set: { status: 'past_due', updated_at: now } });
        await this.db
          .collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS)
          .updateOne({ tenantId }, { $set: { status: 'past_due', updated_at: now } });
      }
    }

    await webhooksCol.insertOne({
      _id: uuidv7(),
      provider: params.provider,
      event_id: eventId,
      event_type: eventType,
      payload: params.payload,
      status: 'processed',
      error_message: null,
      processed_at: now,
      created_at: now,
    });

    await this.audit.record({
      actorType: 'webhook',
      tenantId,
      action: `webhook.${params.provider}.${eventType}`,
      targetType: 'webhook_event',
      targetId: eventId,
    });

    return { ok: true, deduplicated: false };
  }
}
