'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform } from '@counterdesk/contracts/permissions';
import { Button, Input, StatusPill, SurfaceCard } from '@counterdesk/ui';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { MasterShell } from '../../components/master-shell';
import { formatMasterMoney, minorToInput, parseMoneyToMinor } from '../../lib/admin-api';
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
  const [message, setMessage] = useState<string | null>(null);
  const [refundInvoice, setRefundInvoice] = useState<InvoiceRow | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);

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
      {message ? (
        <div
          role="status"
          className="mb-4 rounded-md border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-3 text-sm text-[var(--cd-status-green-fg)]"
        >
          {message}
        </div>
      ) : null}

      <div className="flex flex-col gap-5">
        <SurfaceCard className="overflow-hidden p-0">
          <h2 className="px-5 pt-4 pb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">
            Invoices ({invoices.length})
          </h2>
          <div
            tabIndex={0}
            role="region"
            aria-label="Invoices table"
            className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]">
                  <th className="px-4 py-3">Number</th>
                  <th className="px-4 py-3">Tenant</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-[var(--cd-border)] last:border-b-0 hover:bg-[var(--cd-surface-muted)]">
                    <td className="px-4 py-3 font-mono font-semibold">{inv.number}</td>
                    <td className="px-4 py-3">{inv.tenant_name}</td>
                    <td className="px-4 py-3 font-mono">
                      {formatMasterMoney(inv.total_minor, inv.currency)}
                    </td>
                    <td className="px-4 py-3 capitalize">
                      <StatusPill tone={inv.status === 'paid' ? 'green' : 'grey'}>
                        {inv.status}
                      </StatusPill>
                    </td>
                    <td className="px-4 py-3">
                      {role && canPlatform(role, 'billing.refund') && inv.status === 'paid' ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => {
                            setRefundInvoice(inv);
                            setRefundAmount(minorToInput(inv.total_minor, inv.currency));
                            setRefundReason('');
                          }}
                          className="min-h-[38px] px-3 text-xs"
                        >
                          Refund
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>

        <div className="grid gap-4 lg:grid-cols-2">
          <SurfaceCard>
            <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">Coupons</h2>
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
                className="mb-4 flex gap-2"
              >
                <Input
                  required
                  aria-label="Coupon code"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="Code (e.g. LAUNCH20)"
                  className="flex-1 uppercase"
                />
                <Input
                  type="number"
                  aria-label="Coupon discount percentage"
                  min={1}
                  max={100}
                  value={couponPct}
                  onChange={(e) => setCouponPct(e.target.value)}
                  className="w-24 font-mono"
                />
                <Button type="submit" variant="primary" className="shrink-0">
                  Add
                </Button>
              </form>
            ) : null}
            <ul className="flex flex-col gap-2 text-xs">
              {coupons.map((c) => (
                <li
                  key={c.id}
                  className="flex justify-between rounded-[16px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5"
                >
                  <span className="font-mono font-semibold">{c.code}</span>
                  <span>
                    {c.discount_value}
                    {c.discount_type === 'percent' ? '%' : ' minor'} · {c.redemptions_count} used
                  </span>
                </li>
              ))}
            </ul>
          </SurfaceCard>

          <SurfaceCard>
            <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">
              Webhook events ({webhooks.length})
            </h2>
            <ul className="flex flex-col gap-2 text-xs">
              {webhooks.map((w) => (
                <li
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded-[16px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-medium">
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
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        void authedFetch(`/admin/v1/webhooks/${w.id}/replay`, {
                          method: 'POST',
                        })
                          .then(load)
                          .catch((err: unknown) =>
                            setError(err instanceof Error ? err.message : 'Failed to replay webhook'),
                          )
                      }
                      className="min-h-[36px] shrink-0 px-3 text-xs"
                    >
                      Replay
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </SurfaceCard>
        </div>

        <SurfaceCard>
          <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">
            Active subscriptions ({subs.length})
          </h2>
          <ul className="grid gap-2 text-xs sm:grid-cols-2">
            {subs.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between rounded-[16px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5"
              >
                <span className="font-medium">
                  {s.tenant_name} · {s.plan_name} ({s.billing_period})
                </span>
                <StatusPill tone={s.status === 'active' ? 'green' : 'blue'}>{s.status}</StatusPill>
              </li>
            ))}
          </ul>
        </SurfaceCard>
      </div>
      {refundInvoice ? (
        <ConfirmDialog
          open
          title={`Refund invoice ${refundInvoice.number}?`}
          description={`Issue a refund for ${refundInvoice.tenant_name} (max ${formatMasterMoney(refundInvoice.total_minor, refundInvoice.currency)}).`}
          confirmLabel="Confirm refund"
          variant="danger"
          loading={refunding}
          disabled={
            !refundReason.trim() ||
            (() => {
              const parsed = parseMoneyToMinor(refundAmount, refundInvoice.currency);
              return parsed === null || parsed <= 0 || parsed > refundInvoice.total_minor;
            })()
          }
          onConfirm={async () => {
            const amountMinor = parseMoneyToMinor(refundAmount, refundInvoice.currency);
            const reason = refundReason.trim();
            if (
              amountMinor === null ||
              amountMinor <= 0 ||
              amountMinor > refundInvoice.total_minor ||
              !reason
            ) {
              return;
            }
            setRefunding(true);
            setError(null);
            setMessage(null);
            try {
              await authedFetch(`/admin/v1/invoices/${refundInvoice.id}/refund`, {
                method: 'POST',
                body: { amount_minor: amountMinor, reason },
              });
              setMessage(
                `Refunded ${formatMasterMoney(amountMinor, refundInvoice.currency)} on ${refundInvoice.number}.`,
              );
              setRefundInvoice(null);
              await load();
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : 'Refund failed');
            } finally {
              setRefunding(false);
            }
          }}
          onClose={() => setRefundInvoice(null)}
        >
          <div className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="refund-amount"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Refund amount ({refundInvoice.currency})
              </label>
              <Input
                id="refund-amount"
                type="text"
                inputMode="decimal"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="refund-reason"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Reason (required)
              </label>
              <Input
                id="refund-reason"
                type="text"
                required
                placeholder="Reason for refund"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
            </div>
          </div>
        </ConfirmDialog>
      ) : null}
    </MasterShell>
  );
}
