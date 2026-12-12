import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Pool, PoolClient } from 'pg';
import { SessionCacheService } from '../auth/session-cache.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import type { AppEnv } from '../config/env.schema.js';
import { PG_POOL, REDIS_CLIENT } from '../infra/infra.tokens.js';
import { issueSequentialGstInvoice } from './gst-invoice.utils.js';
import {
  PaymentGatewayService,
  verifyRazorpaySignature,
  verifyStripeSignature,
} from './payment-gateway.service.js';

export const BILLING_WEBHOOKS_QUEUE = 'billing-webhooks';

export interface ParsedWebhookMeta {
  externalEventId: string;
  eventType: string;
  tenantId?: string;
  gatewaySubscriptionId?: string;
  gatewayPaymentId?: string;
  gatewayInvoiceId?: string;
  planCode?: string;
  billingPeriod?: 'month' | 'year';
  amountMinor?: number;
  discountMinor?: number;
  currency?: string;
  failureReason?: string;
}

@Injectable()
export class WebhookProcessorService {
  private readonly logger = new Logger(WebhookProcessorService.name);
  private readonly defaultTaxBps: number;

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @InjectQueue(BILLING_WEBHOOKS_QUEUE) private readonly queue: Queue,
    @Inject(ConfigService) config: ConfigService<AppEnv, true>,
    @Inject(PaymentGatewayService) private readonly gateway: PaymentGatewayService,
    @Inject(SessionCacheService) private readonly sessionCache: SessionCacheService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {
    this.defaultTaxBps = config.get('GST_TAX_RATE_BPS', { infer: true });
  }

  async ingest(params: {
    provider: 'razorpay' | 'stripe';
    rawBody: Buffer;
    signatureHeader: string;
    payload: Record<string, unknown>;
  }) {
    const valid =
      params.provider === 'razorpay'
        ? verifyRazorpaySignature(
            params.rawBody,
            params.signatureHeader,
            this.gateway.getRazorpayWebhookSecret(),
          )
        : verifyStripeSignature(
            params.rawBody,
            params.signatureHeader,
            this.gateway.getStripeWebhookSecret(),
          );

    if (!valid) {
      throw new UnauthorizedException({
        code: 'invalid_webhook_signature',
        message: 'Invalid payment gateway webhook signature',
      });
    }

    const meta = this.extractMeta(params.provider, params.payload);
    const eventRowId = uuidv7();

    const insertRes = await this.pool.query<{ id: string }>(
      `INSERT INTO webhook_events (id, provider, external_event_id, event_type, signature_valid, payload, status)
       VALUES ($1, $2, $3, $4, true, $5::jsonb, 'pending')
       ON CONFLICT (provider, external_event_id) DO NOTHING
       RETURNING id`,
      [
        eventRowId,
        params.provider,
        meta.externalEventId,
        meta.eventType,
        JSON.stringify(params.payload),
      ],
    );

    if (insertRes.rowCount === 0) {
      return { received: true, duplicate: true };
    }

    if (this.redis.status === 'ready') {
      await this.queue.add(
        'process',
        { webhookEventId: eventRowId },
        { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
      );
    } else {
      await this.processEvent(eventRowId);
    }

    return { received: true, duplicate: false, webhook_event_id: eventRowId };
  }

  async processEvent(webhookEventId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{
        id: string;
        provider: 'razorpay' | 'stripe';
        external_event_id: string;
        event_type: string;
        payload: Record<string, unknown>;
        status: string;
      }>('SELECT * FROM webhook_events WHERE id = $1 FOR UPDATE', [webhookEventId]);

      const event = rows[0];
      if (!event || event.status === 'processed') {
        await client.query('COMMIT');
        return;
      }

      const meta = this.extractMeta(event.provider, event.payload);
      await this.applyLifecycleEvent(client, event.provider, meta);

      await client.query(
        `UPDATE webhook_events
            SET status = 'processed',
                attempts = attempts + 1,
                last_error = NULL,
                processed_at = now()
          WHERE id = $1`,
        [webhookEventId],
      );
      await client.query('COMMIT');
    } catch (err: unknown) {
      await client.query('ROLLBACK').catch(() => undefined);
      const msg = err instanceof Error ? err.message : 'Unknown webhook processing error';
      this.logger.error(`Webhook ${webhookEventId} failed: ${msg}`);
      await this.pool.query(
        `UPDATE webhook_events
            SET status = 'failed',
                attempts = attempts + 1,
                last_error = $2
          WHERE id = $1`,
        [webhookEventId, msg],
      );
    } finally {
      client.release();
    }
  }

  private async applyLifecycleEvent(
    client: PoolClient,
    provider: 'razorpay' | 'stripe',
    meta: ParsedWebhookMeta,
  ) {
    const subRes = await client.query<{
      id: string;
      tenant_id: string;
      plan_id: string;
      scheduled_plan_id: string | null;
      billing_period: 'month' | 'year';
      status: string;
      retry_count: number;
      current_period_end: Date;
    }>(
      meta.tenantId
        ? 'SELECT * FROM subscriptions WHERE tenant_id = $1 FOR UPDATE'
        : 'SELECT * FROM subscriptions WHERE gateway_subscription_id = $1 FOR UPDATE',
      [meta.tenantId ?? meta.gatewaySubscriptionId],
    );

    const sub = subRes.rows[0];
    if (!sub) {
      throw new Error('Matching subscription not found for webhook event');
    }

    const type = meta.eventType;
    if (
      type === 'subscription.charged' ||
      type === 'invoice.paid' ||
      type === 'payment.captured' ||
      type === 'checkout.session.completed'
    ) {
      let targetPlanId = sub.scheduled_plan_id ?? sub.plan_id;
      if (meta.planCode) {
        const planLookup = await client.query<{ id: string }>(
          'SELECT id FROM plans WHERE code = $1',
          [meta.planCode],
        );
        if (planLookup.rows[0]) {
          targetPlanId = planLookup.rows[0].id;
        }
      }

      const planRes = await client.query<{
        name: string;
        price_monthly_minor: string;
        price_yearly_minor: string;
        currency: string;
      }>('SELECT name, price_monthly_minor, price_yearly_minor, currency FROM plans WHERE id = $1', [
        targetPlanId,
      ]);
      const plan = planRes.rows[0];
      const billingPeriod = meta.billingPeriod ?? sub.billing_period;
      const intervalSql = billingPeriod === 'year' ? '1 year' : '1 month';

      await client.query(
        `UPDATE subscriptions
            SET plan_id = $1,
                scheduled_plan_id = NULL,
                billing_period = $2,
                status = 'active',
                gateway = $3,
                gateway_subscription_id = COALESCE($4, gateway_subscription_id),
                current_period_start = now(),
                current_period_end = now() + $5::interval,
                past_due_since = NULL,
                retry_count = 0
          WHERE id = $6`,
        [
          targetPlanId,
          billingPeriod,
          provider,
          meta.gatewaySubscriptionId ?? null,
          intervalSql,
          sub.id,
        ],
      );

      await client.query(`UPDATE tenants SET status = 'active' WHERE id = $1`, [sub.tenant_id]);

      const subtotalMinor =
        meta.amountMinor ??
        Number(
          billingPeriod === 'year' ? plan?.price_yearly_minor ?? 0 : plan?.price_monthly_minor ?? 0,
        );
      const discountMinor = meta.discountMinor ?? 0;
      const currency = meta.currency ?? plan?.currency ?? 'INR';

      const invoice = await issueSequentialGstInvoice(client, {
        tenantId: sub.tenant_id,
        subscriptionId: sub.id,
        subtotalMinor,
        discountMinor,
        taxRateBps: this.defaultTaxBps,
        currency,
        gateway: provider,
        gatewayInvoiceId: meta.gatewayInvoiceId,
        planName: plan?.name ?? 'Subscription',
      });

      const totalPaid = Number((invoice as { total_minor: string }).total_minor);
      if (totalPaid > 0) {
        await client.query(
          `INSERT INTO subscription_payments (
            id, tenant_id, subscription_id, invoice_id, gateway, gateway_payment_id,
            amount_minor, currency, status, paid_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'captured', now())
          ON CONFLICT (gateway, gateway_payment_id) WHERE gateway_payment_id IS NOT NULL DO NOTHING`,
          [
            uuidv7(),
            sub.tenant_id,
            sub.id,
            (invoice as { id: string }).id,
            provider,
            meta.gatewayPaymentId ?? `pay_${meta.externalEventId}`,
            totalPaid,
            currency,
          ],
        );
      }

      await this.audit.record(
        {
          actorType: 'webhook',
          tenantId: sub.tenant_id,
          action: 'subscription.payment_captured',
          targetType: 'subscription',
          targetId: sub.id,
          afterState: { status: 'active', plan_id: targetPlanId, invoice_id: (invoice as { id: string }).id },
          metadata: { provider, external_event_id: meta.externalEventId },
        },
        client,
      );
    } else if (
      type === 'invoice.payment_failed' ||
      type === 'payment.failed' ||
      type === 'subscription.halted'
    ) {
      const nextRetry = sub.retry_count + 1;
      const shouldSuspend = nextRetry >= 4 || type === 'subscription.halted';
      const nextStatus = shouldSuspend ? 'suspended' : 'past_due';

      await client.query(
        `UPDATE subscriptions
            SET status = $1,
                retry_count = $2,
                past_due_since = COALESCE(past_due_since, now())
          WHERE id = $3`,
        [nextStatus, nextRetry, sub.id],
      );
      await client.query(`UPDATE tenants SET status = $1 WHERE id = $2`, [nextStatus, sub.tenant_id]);

      await client.query(
        `INSERT INTO subscription_payments (
          id, tenant_id, subscription_id, gateway, gateway_payment_id,
          amount_minor, currency, status, failure_reason, attempt_number
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'failed', $8, $9)
        ON CONFLICT (gateway, gateway_payment_id) WHERE gateway_payment_id IS NOT NULL DO NOTHING`,
        [
          uuidv7(),
          sub.tenant_id,
          sub.id,
          provider,
          meta.gatewayPaymentId ?? `fail_${meta.externalEventId}`,
          Math.max(1, meta.amountMinor ?? 100),
          meta.currency ?? 'INR',
          meta.failureReason ?? 'Payment declined',
          nextRetry,
        ],
      );

      await this.audit.record(
        {
          actorType: 'webhook',
          tenantId: sub.tenant_id,
          action: shouldSuspend ? 'subscription.suspended' : 'subscription.past_due',
          targetType: 'subscription',
          targetId: sub.id,
          afterState: { status: nextStatus, retry_count: nextRetry },
          metadata: { provider, external_event_id: meta.externalEventId },
        },
        client,
      );
    } else if (type === 'subscription.cancelled' || type === 'customer.subscription.deleted') {
      await client.query(
        `UPDATE subscriptions
            SET status = 'cancelled',
                cancelled_at = COALESCE(cancelled_at, now())
          WHERE id = $1`,
        [sub.id],
      );
      await client.query(
        `UPDATE tenants
            SET status = 'cancelled',
                purge_after = $1
          WHERE id = $2`,
        [new Date(sub.current_period_end.getTime() + 30 * 86400 * 1000).toISOString(), sub.tenant_id],
      );
    }

    await this.invalidateTenantCaches(client, sub.tenant_id);
  }

  private async invalidateTenantCaches(client: PoolClient, tenantId: string) {
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM memberships WHERE tenant_id = $1 AND deleted_at IS NULL',
      [tenantId],
    );
    for (const row of rows) {
      await this.sessionCache.invalidateMembership(row.id);
    }
  }

  private extractMeta(provider: 'razorpay' | 'stripe', payload: Record<string, unknown>): ParsedWebhookMeta {
    if (provider === 'razorpay') {
      const eventType = String(payload['event'] ?? 'unknown');
      const rawEntity = payload['payload'] as Record<string, unknown> | undefined;
      const subEntity = (rawEntity?.['subscription'] as { entity?: Record<string, unknown> } | undefined)
        ?.entity;
      const payEntity = (rawEntity?.['payment'] as { entity?: Record<string, unknown> } | undefined)
        ?.entity;
      const notes = (subEntity?.['notes'] ?? payEntity?.['notes'] ?? payload['notes'] ?? {}) as Record<
        string,
        unknown
      >;

      const externalEventId = String(
        payload['id'] ??
          payload['event_id'] ??
          payEntity?.['id'] ??
          subEntity?.['id'] ??
          `${eventType}:${Date.now()}`,
      );

      return {
        externalEventId,
        eventType,
        tenantId: typeof notes['tenant_id'] === 'string' ? notes['tenant_id'] : undefined,
        planCode: typeof notes['plan_code'] === 'string' ? notes['plan_code'] : undefined,
        billingPeriod:
          notes['billing_period'] === 'year' || notes['billing_period'] === 'month'
            ? notes['billing_period']
            : undefined,
        gatewaySubscriptionId:
          typeof subEntity?.['id'] === 'string' ? subEntity['id'] : undefined,
        gatewayPaymentId: typeof payEntity?.['id'] === 'string' ? payEntity['id'] : undefined,
        amountMinor: typeof payEntity?.['amount'] === 'number' ? payEntity['amount'] : undefined,
        discountMinor: typeof notes['discount_minor'] === 'number' ? notes['discount_minor'] : 0,
        currency: typeof payEntity?.['currency'] === 'string' ? payEntity['currency'] : undefined,
        failureReason:
          typeof payEntity?.['error_description'] === 'string'
            ? payEntity['error_description']
            : undefined,
      };
    }

    // Stripe
    const eventType = String(payload['type'] ?? 'unknown');
    const dataObj = ((payload['data'] as { object?: Record<string, unknown> } | undefined)?.object ??
      {}) as Record<string, unknown>;
    const metadata = (dataObj['metadata'] ?? {}) as Record<string, unknown>;

    return {
      externalEventId: String(payload['id'] ?? `${eventType}:${Date.now()}`),
      eventType,
      tenantId: typeof metadata['tenant_id'] === 'string' ? metadata['tenant_id'] : undefined,
      planCode: typeof metadata['plan_code'] === 'string' ? metadata['plan_code'] : undefined,
      billingPeriod:
        metadata['billing_period'] === 'year' || metadata['billing_period'] === 'month'
          ? metadata['billing_period']
          : undefined,
      gatewaySubscriptionId:
        typeof dataObj['subscription'] === 'string'
          ? dataObj['subscription']
          : typeof dataObj['id'] === 'string' && eventType.includes('subscription')
            ? dataObj['id']
            : undefined,
      gatewayPaymentId:
        typeof dataObj['payment_intent'] === 'string'
          ? dataObj['payment_intent']
          : typeof dataObj['id'] === 'string'
            ? dataObj['id']
            : undefined,
      gatewayInvoiceId: typeof dataObj['id'] === 'string' ? dataObj['id'] : undefined,
      amountMinor:
        typeof dataObj['amount_paid'] === 'number'
          ? dataObj['amount_paid']
          : typeof dataObj['amount_due'] === 'number'
            ? dataObj['amount_due']
            : undefined,
      discountMinor:
        typeof metadata['discount_minor'] === 'number' ? metadata['discount_minor'] : 0,
      currency:
        typeof dataObj['currency'] === 'string'
          ? dataObj['currency'].toUpperCase()
          : undefined,
      failureReason:
        typeof dataObj['last_payment_error'] === 'string' ? dataObj['last_payment_error'] : undefined,
    };
  }
}

@Processor(BILLING_WEBHOOKS_QUEUE)
export class BillingWebhookWorker extends WorkerHost {
  constructor(
    @Inject(WebhookProcessorService) private readonly processor: WebhookProcessorService,
  ) {
    super();
  }

  async process(job: Job<{ webhookEventId: string }>): Promise<void> {
    await this.processor.processEvent(job.data.webhookEventId);
  }
}
