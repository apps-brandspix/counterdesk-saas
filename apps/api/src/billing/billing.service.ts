import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Pool } from 'pg';
import { PlanLimitService } from '../common/limits/plan-limit.service.js';
import type { AppEnv } from '../config/env.schema.js';
import { PG_POOL } from '../infra/infra.tokens.js';
import { buildGstInvoicePdfBuffer } from './gst-invoice.utils.js';
import { PaymentGatewayService } from './payment-gateway.service.js';

@Injectable()
export class BillingService {
  private readonly taxRateBps: number;

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(ConfigService) config: ConfigService<AppEnv, true>,
    @Inject(PlanLimitService) private readonly planLimits: PlanLimitService,
    @Inject(PaymentGatewayService) private readonly gateway: PaymentGatewayService,
  ) {
    this.taxRateBps = config.get('GST_TAX_RATE_BPS', { infer: true });
  }

  async listPlans() {
    const { rows } = await this.pool.query(
      `SELECT id, code, name, price_monthly_minor::bigint, price_yearly_minor::bigint,
              currency, trial_days, limits, features
         FROM plans
        WHERE active = true AND deleted_at IS NULL
        ORDER BY price_monthly_minor ASC`,
    );
    return {
      items: rows.map((r) => ({
        ...r,
        price_monthly_minor: Number((r as { price_monthly_minor: string }).price_monthly_minor),
        price_yearly_minor: Number((r as { price_yearly_minor: string }).price_yearly_minor),
      })),
    };
  }

  async getSubscriptionOverview(tenantId: string) {
    const subRes = await this.pool.query(
      `SELECT s.*, p.code AS plan_code, p.name AS plan_name,
              p.price_monthly_minor::bigint, p.price_yearly_minor::bigint,
              p.limits AS plan_limits, p.features AS plan_features
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
        WHERE s.tenant_id = $1`,
      [tenantId],
    );
    const sub = subRes.rows[0];
    if (!sub) {
      throw new NotFoundException({ code: 'not_found', message: 'Subscription not found' });
    }

    const client = await this.pool.connect();
    let limitsAndUsage;
    try {
      limitsAndUsage = await this.planLimits.getLimitsAndUsage(client, tenantId);
    } finally {
      client.release();
    }

    const payments = await this.pool.query(
      `SELECT id, invoice_id, gateway, amount_minor::bigint, currency, status,
              failure_reason, attempt_number, paid_at, created_at
         FROM subscription_payments
        WHERE tenant_id = $1
        ORDER BY created_at DESC
        LIMIT 25`,
      [tenantId],
    );

    return {
      subscription: {
        ...sub,
        price_monthly_minor: Number((sub as { price_monthly_minor: string }).price_monthly_minor),
        price_yearly_minor: Number((sub as { price_yearly_minor: string }).price_yearly_minor),
      },
      limits: limitsAndUsage.limits,
      usage: limitsAndUsage.usage,
      tax_rate_bps: this.taxRateBps,
      payments: payments.rows.map((p) => ({
        ...p,
        amount_minor: Number((p as { amount_minor: string }).amount_minor),
      })),
    };
  }

  async createCheckout(params: {
    tenantId: string;
    planCode: string;
    billingPeriod: 'month' | 'year';
    couponCode?: string;
  }) {
    const tenantRes = await this.pool.query<{ country_code: string; currency: string }>(
      'SELECT country_code, currency FROM tenants WHERE id = $1',
      [params.tenantId],
    );
    const tenant = tenantRes.rows[0];
    if (!tenant) {
      throw new NotFoundException({ code: 'not_found', message: 'Tenant not found' });
    }

    const planRes = await this.pool.query<{
      id: string;
      code: string;
      name: string;
      price_monthly_minor: string;
      price_yearly_minor: string;
      limits: { max_users?: number | null; max_open_cards?: number | null };
    }>(
      'SELECT id, code, name, price_monthly_minor, price_yearly_minor, limits FROM plans WHERE code = $1 AND active = true',
      [params.planCode],
    );
    const plan = planRes.rows[0];
    if (!plan) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Unknown subscription plan',
        fields: { plan_code: 'invalid' },
      });
    }

    const baseMinor = Number(
      params.billingPeriod === 'year' ? plan.price_yearly_minor : plan.price_monthly_minor,
    );
    let discountMinor = 0;

    if (params.couponCode) {
      const couponRes = await this.pool.query<{
        id: string;
        discount_type: 'percent' | 'fixed_minor';
        discount_value: number;
        max_redemptions: number | null;
        redemptions_count: number;
        expires_at: Date | null;
      }>(
        'SELECT * FROM coupons WHERE upper(code) = upper($1) AND active = true',
        [params.couponCode.trim()],
      );
      const coupon = couponRes.rows[0];
      if (
        !coupon ||
        (coupon.expires_at && coupon.expires_at.getTime() < Date.now()) ||
        (coupon.max_redemptions !== null && coupon.redemptions_count >= coupon.max_redemptions)
      ) {
        throw new BadRequestException({
          code: 'invalid_coupon',
          message: 'Coupon code is invalid or expired',
          fields: { coupon_code: 'invalid' },
        });
      }
      discountMinor =
        coupon.discount_type === 'percent'
          ? Math.round((baseMinor * coupon.discount_value) / 100)
          : Math.min(baseMinor, coupon.discount_value);
    }

    const client = await this.pool.connect();
    const downgradeWarnings: string[] = [];
    try {
      const lu = await this.planLimits.getLimitsAndUsage(client, params.tenantId);
      if (typeof plan.limits.max_users === 'number' && lu.usage.users > plan.limits.max_users) {
        downgradeWarnings.push(
          `Current users (${lu.usage.users}) exceed ${plan.name} limit (${plan.limits.max_users})`,
        );
      }
      if (
        typeof plan.limits.max_open_cards === 'number' &&
        lu.usage.open_cards > plan.limits.max_open_cards
      ) {
        downgradeWarnings.push(
          `Current open cards (${lu.usage.open_cards}) exceed ${plan.name} limit (${plan.limits.max_open_cards})`,
        );
      }
    } finally {
      client.release();
    }

    const subtotalAfterDiscount = Math.max(0, baseMinor - discountMinor);
    const taxMinor = Math.round((subtotalAfterDiscount * this.taxRateBps) / 10000);
    const totalMinor = subtotalAfterDiscount + taxMinor;

    const checkout = await this.gateway.createHostedCheckout({
      tenantId: params.tenantId,
      planCode: plan.code,
      billingPeriod: params.billingPeriod,
      amountMinor: totalMinor,
      currency: tenant.currency,
      countryCode: tenant.country_code,
      couponCode: params.couponCode,
    });

    await this.pool.query(
      `UPDATE subscriptions
          SET gateway = $1,
              gateway_subscription_id = $2
        WHERE tenant_id = $3`,
      [checkout.gateway, checkout.gateway_session_id, params.tenantId],
    );

    return {
      ...checkout,
      plan_code: plan.code,
      billing_period: params.billingPeriod,
      subtotal_minor: baseMinor,
      discount_minor: discountMinor,
      tax_minor: taxMinor,
      total_minor: totalMinor,
      currency: tenant.currency,
      downgrade_warnings: downgradeWarnings,
    };
  }

  async createPortal(tenantId: string) {
    const subRes = await this.pool.query<{
      gateway: 'razorpay' | 'stripe' | 'manual';
      gateway_customer_id: string | null;
    }>('SELECT gateway, gateway_customer_id FROM subscriptions WHERE tenant_id = $1', [tenantId]);
    const sub = subRes.rows[0];
    if (!sub) {
      throw new NotFoundException({ code: 'not_found', message: 'Subscription not found' });
    }
    return this.gateway.createCustomerPortal({
      gateway: sub.gateway,
      gatewayCustomerId: sub.gateway_customer_id,
    });
  }

  async listInvoices(tenantId: string) {
    const { rows } = await this.pool.query(
      `SELECT id, financial_year, number, subtotal_minor::bigint, discount_minor::bigint,
              tax_rate_bps, tax_minor::bigint, total_minor::bigint, currency, status,
              billing_snapshot, line_items, gateway, issued_at, paid_at, pdf_url
         FROM invoices
        WHERE tenant_id = $1
        ORDER BY issued_at DESC NULLS LAST, created_at DESC`,
      [tenantId],
    );
    return {
      items: rows.map((inv) => ({
        ...inv,
        subtotal_minor: Number((inv as { subtotal_minor: string }).subtotal_minor),
        discount_minor: Number((inv as { discount_minor: string }).discount_minor),
        tax_minor: Number((inv as { tax_minor: string }).tax_minor),
        total_minor: Number((inv as { total_minor: string }).total_minor),
      })),
    };
  }

  async getInvoicePdf(tenantId: string, invoiceId: string): Promise<{ filename: string; pdf: Buffer }> {
    const { rows } = await this.pool.query<{
      id: string;
      number: string;
      financial_year: string;
      subtotal_minor: string;
      discount_minor: string;
      tax_rate_bps: number;
      tax_minor: string;
      total_minor: string;
      currency: string;
      status: string;
      issued_at: Date;
      billing_snapshot: { tenant_name?: string; legal_name?: string; gstin?: string; address?: string };
      line_items: Array<{ description?: string }>;
    }>(
      'SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2',
      [invoiceId, tenantId],
    );
    const inv = rows[0];
    if (!inv) {
      throw new NotFoundException({ code: 'not_found', message: 'Invoice not found' });
    }

    const pdf = buildGstInvoicePdfBuffer({
      number: inv.number,
      financial_year: inv.financial_year,
      tenant_name: inv.billing_snapshot?.tenant_name ?? '',
      billing_legal_name: inv.billing_snapshot?.legal_name,
      billing_gstin: inv.billing_snapshot?.gstin,
      billing_address: inv.billing_snapshot?.address,
      plan_name: inv.line_items?.[0]?.description ?? 'Counter Desk Subscription',
      subtotal_minor: Number(inv.subtotal_minor),
      discount_minor: Number(inv.discount_minor),
      tax_rate_bps: inv.tax_rate_bps,
      tax_minor: Number(inv.tax_minor),
      total_minor: Number(inv.total_minor),
      currency: inv.currency,
      issued_at: (inv.issued_at ?? new Date()).toISOString(),
      status: inv.status,
    });

    return { filename: `${inv.number}.pdf`, pdf };
  }
}
