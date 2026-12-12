'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform } from '@counterdesk/contracts/permissions';
import { MasterShell } from '../../components/master-shell';
import { formatMasterMoney } from '../../lib/admin-api';
import { useMasterAuth } from '../../lib/master-auth-context';

interface SubRow {
  id: string;
  tenant_name: string;
  plan_name: string;
  status: string;
  billing_period: string;
}

interface InvoiceRow {
  id: string;
  number: string;
  tenant_name: string;
  total_minor: number;
  currency: string;
  status: string;
}

interface CouponRow {
  id: string;
  code: string;
  discount_type: string;
  discount_value: number;
  redemptions_count: number;
  active: boolean;
}

interface WebhookRow {
  id: string;
  provider: string;
  external_event_id: string;
  event_type: string;
  status: string;
  last_error: string | null;
}

export default function MasterBillingPage() {
  const { me, authedFetch } = useMasterAuth();
  const [subs, setSubs] = useState<SubRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [couponPct, setCouponPct] = useState('10');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    try {
      const [s, i, c, w] = await Promise.all([
        authedFetch<{ items: SubRow[] }>('/admin/v1/subscriptions'),
        authedFetch<{ items: InvoiceRow[] }>('/admin/v1/invoices'),
        authedFetch<{ items: CouponRow[] }>('/admin/v1/coupons'),
        authedFetch<{ items: WebhookRow[] }>('/admin/v1/webhooks'),
      ]);
      setSubs(s.items);
      setInvoices(i.items);
      setCoupons(c.items);
      setWebhooks(w.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load billing');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const role = me?.platform_user.role;

  return (
    <MasterShell title="Billing, invoices & webhooks">
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <div className="flex flex-col gap-5">
        <section className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
          <h2 className="mb-3 text-sm font-semibold">Invoices ({invoices.length})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--cd-border)] text-[var(--cd-text-muted)]">
                  <th className="py-2 pr-4">Number</th>
                  <th className="py-2 pr-4">Tenant</th>
                  <th className="py-2 pr-4">Total</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                    <td className="py-2 pr-4 font-mono">{inv.number}</td>
                    <td className="py-2 pr-4">{inv.tenant_name}</td>
                    <td className="py-2 pr-4 font-mono">
                      {formatMasterMoney(inv.total_minor, inv.currency)}
                    </td>
                    <td className="py-2 pr-4 capitalize">{inv.status}</td>
                    <td className="py-2">
                      {role && canPlatform(role, 'billing.refund') && inv.status === 'paid' ? (
                        <button
                          type="button"
                          onClick={() =>
                            void authedFetch(`/admin/v1/invoices/${inv.id}/refund`, {
                              method: 'POST',
                              body: { amount_minor: inv.total_minor, reason: 'Admin refund' },
                            }).then(load)
                          }
                          className="rounded border border-[var(--cd-border)] px-2 py-1"
                        >
                          Refund
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
            <h2 className="mb-3 text-sm font-semibold">Coupons</h2>
            {role && canPlatform(role, 'billing.coupons') ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void authedFetch('/admin/v1/coupons', {
                    method: 'POST',
                    body: {
                      code: couponCode,
                      discount_type: 'percent',
                      discount_value: Number(couponPct),
                    },
                  }).then(() => {
                    setCouponCode('');
                    return load();
                  });
                }}
                className="mb-3 flex gap-2"
              >
                <input
                  required
                  aria-label="Coupon code"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="Code (e.g. LAUNCH20)"
                  className="min-h-[38px] flex-1 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs uppercase"
                />
                <input
                  type="number"
                  aria-label="Coupon discount percentage"
                  min={1}
                  max={100}
                  value={couponPct}
                  onChange={(e) => setCouponPct(e.target.value)}
                  className="min-h-[38px] w-20 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 text-xs"
                />
                <button
                  type="submit"
                  className="min-h-[38px] rounded-md bg-[var(--cd-accent)] px-3 text-xs font-medium text-white"
                >
                  Add
                </button>
              </form>
            ) : null}
            <ul className="divide-y divide-[var(--cd-border)] text-xs">
              {coupons.map((c) => (
                <li key={c.id} className="flex justify-between py-2">
                  <span className="font-mono font-medium">{c.code}</span>
                  <span>
                    {c.discount_value}
                    {c.discount_type === 'percent' ? '%' : ' minor'} · {c.redemptions_count} used
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
            <h2 className="mb-3 text-sm font-semibold">Webhook events ({webhooks.length})</h2>
            <ul className="divide-y divide-[var(--cd-border)] text-xs">
              {webhooks.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono">
                      {w.provider} · {w.event_type}
                    </p>
                    <p className="truncate text-[var(--cd-text-muted)]">
                      {w.status}
                      {w.last_error ? ` — ${w.last_error}` : ''}
                    </p>
                  </div>
                  {role &&
                  canPlatform(role, 'billing.webhooks_replay') &&
                  w.status === 'failed' ? (
                    <button
                      type="button"
                      onClick={() =>
                        void authedFetch(`/admin/v1/webhooks/${w.id}/replay`, {
                          method: 'POST',
                        }).then(load)
                      }
                      className="shrink-0 rounded border border-[var(--cd-border)] px-2 py-1"
                    >
                      Replay
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
          <h2 className="mb-3 text-sm font-semibold">Active subscriptions ({subs.length})</h2>
          <ul className="divide-y divide-[var(--cd-border)] text-xs">
            {subs.map((s) => (
              <li key={s.id} className="flex justify-between py-2">
                <span>
                  {s.tenant_name} · {s.plan_name} ({s.billing_period})
                </span>
                <span className="capitalize text-[var(--cd-text-muted)]">{s.status}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </MasterShell>
  );
}
