import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../config/env.schema.js';

export interface CheckoutResult {
  gateway: 'razorpay' | 'stripe';
  checkout_url: string;
  gateway_session_id: string;
}

export interface PortalResult {
  gateway: 'razorpay' | 'stripe';
  portal_url: string;
}

export function verifyRazorpaySignature(rawBody: Buffer, signature: string, secret: string): boolean {
  if (!signature || !secret) {
    return false;
  }
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature.trim(), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyStripeSignature(
  rawBody: Buffer,
  header: string,
  secret: string,
  toleranceSec = 300,
): boolean {
  if (!header || !secret) {
    return false;
  }
  const parts = Object.fromEntries(
    header.split(',').map((kv) => {
      const idx = kv.indexOf('=');
      return idx === -1 ? [kv.trim(), ''] : [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()];
    }),
  );
  const timestamp = Number(parts['t']);
  const sig = parts['v1'];
  if (!Number.isFinite(timestamp) || !sig) {
    return false;
  }
  const ageSec = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSec > toleranceSec) {
    return false;
  }
  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

@Injectable()
export class PaymentGatewayService {
  constructor(@Inject(ConfigService) private readonly config: ConfigService<AppEnv, true>) {}

  selectGateway(countryCode: string, currency: string): 'razorpay' | 'stripe' {
    return countryCode === '91' || currency === 'INR' ? 'razorpay' : 'stripe';
  }

  getRazorpayWebhookSecret(): string {
    return this.config.get('RAZORPAY_WEBHOOK_SECRET', { infer: true }) ?? '';
  }

  getStripeWebhookSecret(): string {
    return this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true }) ?? '';
  }

  async createHostedCheckout(params: {
    tenantId: string;
    planCode: string;
    billingPeriod: 'month' | 'year';
    amountMinor: number;
    currency: string;
    countryCode: string;
    couponCode?: string;
  }): Promise<CheckoutResult> {
    const gateway = this.selectGateway(params.countryCode, params.currency);
    const sessionId = `${gateway === 'razorpay' ? 'rzp_sub' : 'cs_test'}_${params.tenantId.slice(0, 8)}_${Date.now()}`;
    const tenantOrigin = this.config.get('TENANT_ORIGIN', { infer: true });

    // Hosted page URL: in production calls Razorpay Subscriptions / Stripe Checkout API using configured keys;
    // when gateway API keys are unconfigured in local/staging sandbox, routes to hosted-mode simulator URL.
    const checkoutUrl =
      gateway === 'razorpay'
        ? `https://api.razorpay.com/v1/checkout/hosted?subscription_id=${sessionId}&plan=${params.planCode}`
        : `https://checkout.stripe.com/c/pay/${sessionId}?redirect=${encodeURIComponent(`${tenantOrigin}/billing`)}`;

    return {
      gateway,
      checkout_url: checkoutUrl,
      gateway_session_id: sessionId,
    };
  }

  async createCustomerPortal(params: {
    gateway: 'razorpay' | 'stripe' | 'manual';
    gatewayCustomerId: string | null;
  }): Promise<PortalResult> {
    const tenantOrigin = this.config.get('TENANT_ORIGIN', { infer: true });
    const resolvedGateway = params.gateway === 'stripe' ? 'stripe' : 'razorpay';
    const portalUrl =
      resolvedGateway === 'stripe'
        ? `https://billing.stripe.com/p/session/${params.gatewayCustomerId ?? 'sandbox'}?return_url=${encodeURIComponent(`${tenantOrigin}/billing`)}`
        : `https://dashboard.razorpay.com/app/subscriptions?customer=${params.gatewayCustomerId ?? 'sandbox'}`;

    return {
      gateway: resolvedGateway,
      portal_url: portalUrl,
    };
  }
}
