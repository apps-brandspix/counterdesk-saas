'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Button,
  ErrorBanner,
  ForbiddenState,
  Input,
  LoadingRows,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/primitives';
import { API_BASE_URL } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { formatDateInZone, formatMoney } from '../../lib/format';

interface PlanItem {
  id: string;
  code: string;
  name: string;
  price_monthly_minor: number;
  price_yearly_minor: number;
  currency: string;
  limits: {
    max_users: number | null;
    max_appointments_per_month: number | null;
    max_open_cards: number | null;
  };
}

interface InvoiceItem {
  id: string;
  number: string;
  financial_year: string;
  total_minor: number;
  tax_minor: number;
  currency: string;
  status: string;
  issued_at: string;
}

interface BillingOverview {
  subscription: {
    plan_code: string;
    plan_name: string;
    billing_period: 'month' | 'year';
    status: string;
    current_period_end: string;
  };
  limits: {
    max_users: number | null;
    max_appointments_per_month: number | null;
    max_open_cards: number | null;
  };
  usage: {
    users: number;
    appointments_this_month: number;
    open_cards: number;
  };
  payments: Array<{
    id: string;
    gateway: string;
    amount_minor: number;
    currency: string;
    status: string;
    failure_reason: string | null;
    created_at: string;
  }>;
}

function UsageRow({ label, current, max }: { label: string; current: number; max: number | null }) {
  const pct = max ? Math.min(100, Math.round((current / max) * 100)) : 0;
  const warn = max !== null && current / max >= 0.8;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--cd-text)]">{label}</span>
        <span className="font-mono text-[var(--cd-text-muted)]">
          {current} / {max ?? 'Unlimited'}
        </span>
      </div>
      {max !== null ? (
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cd-border)]">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${pct}%`,
              backgroundColor: warn ? 'var(--cd-status-amber-fg)' : 'var(--cd-accent)',
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

export default function BillingPage() {
  const { me, accessToken, authedFetch } = useAuth();
  const [overview, setOverview] = useState<BillingOverview | null>(null);
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [couponCode, setCouponCode] = useState('');
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    if (!me || !canTenant(me.role, 'billing.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [subRes, plansRes, invRes] = await Promise.all([
        authedFetch<BillingOverview>('/api/v1/billing/subscription'),
        authedFetch<{ items: PlanItem[] }>('/api/v1/billing/plans'),
        authedFetch<{ items: InvoiceItem[] }>('/api/v1/billing/invoices'),
      ]);
      setOverview(subRes);
      setPlans(plansRes.items);
      setInvoices(invRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load billing details');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  const handleCheckout = async (planCode: string) => {
    setError(null);
    setCheckoutMessage(null);
    try {
      const res = await authedFetch<{
        gateway: string;
        checkout_url: string;
        total_minor: number;
        currency: string;
        downgrade_warnings: string[];
      }>('/api/v1/billing/checkout', {
        method: 'POST',
        body: {
          plan_code: planCode,
          billing_period: period,
          coupon_code: couponCode.trim() || undefined,
        },
      });
      const warnText =
        res.downgrade_warnings.length > 0
          ? ` Warnings: ${res.downgrade_warnings.join('; ')}.`
          : '';
      setCheckoutMessage(
        `Hosted ${res.gateway} checkout created (${formatMoney(res.total_minor, res.currency)} incl. GST).${warnText}`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    }
  };

  const handlePortal = async () => {
    try {
      const res = await authedFetch<{ portal_url: string }>('/api/v1/billing/portal', {
        method: 'POST',
      });
      window.open(res.portal_url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not open customer portal');
    }
  };

  const handleDownloadInvoice = async (invoiceId: string, filename: string) => {
    const res = await fetch(`${API_BASE_URL}/api/v1/billing/invoices/${invoiceId}/pdf`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
    if (!res.ok) {
      setError('Failed to download invoice PDF');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!me) {
    return null;
  }

  if (!canTenant(me.role, 'billing.view')) {
    return (
      <AppShell title="Plan & billing">
        <ForbiddenState />
      </AppShell>
    );
  }

  const currency = me.active_tenant?.currency ?? 'INR';

  return (
    <AppShell
      title="Plan & billing"
      primaryAction={
        canTenant(me.role, 'billing.manage') ? (
          <Button variant="secondary" onClick={() => void handlePortal()}>
            <ExternalLink className="h-4 w-4" />
            Payment portal
          </Button>
        ) : null
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadBilling()} />
        </div>
      ) : null}

      {checkoutMessage ? (
        <div className="mb-4 rounded-lg border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-3 text-sm text-[var(--cd-status-green-fg)]">
          {checkoutMessage}
        </div>
      ) : null}

      {loading || !overview ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard tone="dark" className="flex flex-wrap items-center justify-between gap-4 p-6">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-white/70">
                  Current subscription
                </p>
                <h2 className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-bold text-white">
                  {overview.subscription.plan_name} ({overview.subscription.billing_period})
                </h2>
                <p className="mt-1 text-xs text-[#6ee7b7]">
                  Period ends {formatDateInZone(String(overview.subscription.current_period_end), me.active_tenant?.timezone ?? 'UTC')}
                </p>
              </div>
              <StatusPill tone={overview.subscription.status === 'active' ? 'green' : 'blue'}>
                {overview.subscription.status}
              </StatusPill>
            </SurfaceCard>

            <SurfaceCard className="flex flex-col justify-center gap-4">
              <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                Usage against limits
              </h2>
              <UsageRow
                label="Team users"
                current={overview.usage.users}
                max={overview.limits.max_users}
              />
              <UsageRow
                label="Appointments this month"
                current={overview.usage.appointments_this_month}
                max={overview.limits.max_appointments_per_month}
              />
              <UsageRow
                label="Open service cards"
                current={overview.usage.open_cards}
                max={overview.limits.max_open_cards}
              />
            </SurfaceCard>
          </div>

          <SurfaceCard>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-[var(--cd-text)]">
                Choose a plan
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="Coupon code"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  className="w-36 uppercase"
                />
                <div className="inline-flex rounded-full bg-[var(--cd-surface-muted)] p-1">
                  <button
                    type="button"
                    onClick={() => setPeriod('month')}
                    className={`min-h-[40px] rounded-full px-4 text-xs font-semibold transition-colors ${
                      period === 'month'
                        ? 'bg-[var(--cd-accent)] text-white shadow-sm'
                        : 'text-[var(--cd-text-muted)]'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriod('year')}
                    className={`min-h-[40px] rounded-full px-4 text-xs font-semibold transition-colors ${
                      period === 'year'
                        ? 'bg-[var(--cd-accent)] text-white shadow-sm'
                        : 'text-[var(--cd-text-muted)]'
                    }`}
                  >
                    Yearly
                  </button>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {plans.map((plan) => {
                const isCurrent = plan.code === overview.subscription.plan_code;
                const priceMinor =
                  period === 'year' ? plan.price_yearly_minor : plan.price_monthly_minor;
                return (
                  <div
                    key={plan.id}
                    className={`flex flex-col justify-between gap-4 rounded-[20px] p-5 transition-all ${
                      isCurrent
                        ? 'border-2 border-[var(--cd-accent)] bg-[var(--cd-surface-tinted)] shadow-[var(--cd-shadow-card)]'
                        : 'bg-[var(--cd-surface-muted)]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="font-[family-name:var(--cd-font-display)] text-base font-bold text-[var(--cd-text)]">
                          {plan.name}
                        </h3>
                        {isCurrent ? <StatusPill tone="green">Current</StatusPill> : null}
                      </div>
                      <p className="mt-2 font-[family-name:var(--cd-font-display)] text-2xl font-bold tabular-nums text-[var(--cd-text)]">
                        {formatMoney(priceMinor, plan.currency)}{' '}
                        <span className="text-xs font-normal text-[var(--cd-text-muted)]">
                          / {period}
                        </span>
                      </p>
                      <ul className="mt-4 space-y-1.5 text-xs text-[var(--cd-text-muted)]">
                        <li>Users: {plan.limits.max_users ?? 'Unlimited'}</li>
                        <li>
                          Appointments / mo: {plan.limits.max_appointments_per_month ?? 'Unlimited'}
                        </li>
                        <li>Open cards: {plan.limits.max_open_cards ?? 'Unlimited'}</li>
                      </ul>
                    </div>

                    {canTenant(me.role, 'billing.manage') ? (
                      <Button
                        variant={isCurrent ? 'secondary' : 'primary'}
                        withArrow={!isCurrent}
                        onClick={() => void handleCheckout(plan.code)}
                      >
                        {isCurrent ? 'Renew plan' : 'Select plan'}
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </SurfaceCard>

          <SurfaceCard>
            <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
              GST subscription invoices ({invoices.length})
            </h2>
            {invoices.length === 0 ? (
              <p className="text-sm text-[var(--cd-text-muted)]">No invoices issued yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {invoices.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex items-center justify-between gap-3 rounded-[18px] bg-[var(--cd-surface-muted)] px-4 py-3"
                  >
                    <div>
                      <p className="font-mono text-sm font-semibold text-[var(--cd-text)]">
                        {inv.number}
                      </p>
                      <p className="text-xs text-[var(--cd-text-muted)]">
                        {formatDateInZone(String(inv.issued_at), me.active_tenant?.timezone ?? 'UTC')} · Tax{' '}
                        {formatMoney(inv.tax_minor, inv.currency)} · Total{' '}
                        {formatMoney(inv.total_minor, inv.currency)}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      className="min-h-[42px] px-3.5 text-xs"
                      onClick={() => void handleDownloadInvoice(inv.id, inv.number)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>

          {overview.payments.length > 0 ? (
            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                Payment history
              </h2>
              <ul className="flex flex-col gap-2">
                {overview.payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between rounded-[18px] bg-[var(--cd-surface-muted)] px-4 py-2.5 text-xs"
                  >
                    <span>
                      {formatDateInZone(String(p.created_at), me.active_tenant?.timezone ?? 'UTC')} · {p.gateway.toUpperCase()} ·{' '}
                      {p.status}
                      {p.failure_reason ? ` (${p.failure_reason})` : ''}
                    </span>
                    <span className="font-mono font-semibold">
                      {formatMoney(p.amount_minor, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </SurfaceCard>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
