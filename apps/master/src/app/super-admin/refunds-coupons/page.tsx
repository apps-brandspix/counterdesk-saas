'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { SurfaceCard } from '@counterdesk/ui';
import { ConfirmDialog } from '../../../components/confirm-dialog';
import { MasterShell } from '../../../components/master-shell';
import { formatMasterMoney, minorToInput, parseMoneyToMinor } from '../../../lib/admin-api';
import { useMasterAuth } from '../../../lib/master-auth-context';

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

export default function SuperAdminRefundsCouponsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percent' | 'fixed_minor'>('percent');
  const [couponValue, setCouponValue] = useState('15');
  const [refundTarget, setRefundTarget] = useState<InvoiceRow | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    setError(null);
    try {
      const [invRes, coupRes] = await Promise.all([
        authedFetch<{ items: InvoiceRow[] }>('/admin/v1/invoices'),
        authedFetch<{ items: CouponRow[] }>('/admin/v1/coupons'),
      ]);
      setInvoices(invRes.items);
      setCoupons(coupRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load refunds & coupons');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await authedFetch('/admin/v1/coupons', {
        method: 'POST',
        body: {
          code: couponCode.trim().toUpperCase(),
          discount_type: couponType,
          discount_value: Number(couponValue),
        },
      });
      setCouponCode('');
      setMessage('Coupon created.');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create coupon');
    }
  };

  return (
    <MasterShell title="Refunds & coupons">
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

      <div className="grid gap-5 lg:grid-cols-2">
        <SurfaceCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">Invoice refunds</h2>
          <div
            tabIndex={0}
            role="region"
            aria-label="Refundable invoices"
            className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--cd-border)] text-[var(--cd-text-muted)]">
                  <th className="py-2 pr-3">Invoice</th>
                  <th className="py-2 pr-3">Business</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                    <td className="py-2 pr-3 font-mono">{inv.number}</td>
                    <td className="py-2 pr-3">{inv.tenant_name}</td>
                    <td className="py-2 pr-3 font-mono">
                      {formatMasterMoney(inv.total_minor, inv.currency)}
                    </td>
                    <td className="py-2 pr-3 capitalize">{inv.status}</td>
                    <td className="py-2">
                      {inv.status === 'paid' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRefundTarget(inv);
                            setRefundAmount(minorToInput(inv.total_minor, inv.currency));
                            setRefundReason('');
                          }}
                          className="min-h-[34px] rounded border border-[var(--cd-border)] px-2.5 text-xs font-medium hover:bg-[var(--cd-surface-muted)]"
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
        </SurfaceCard>

        <SurfaceCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">Promotional coupons</h2>
          <form onSubmit={handleCreateCoupon} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <input
              required
              aria-label="Coupon code"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="LAUNCH25"
              className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs uppercase sm:col-span-2"
            />
            <select
              aria-label="Discount type"
              value={couponType}
              onChange={(e) => setCouponType(e.target.value as 'percent' | 'fixed_minor')}
              className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 text-xs"
            >
              <option value="percent">% Off</option>
              <option value="fixed_minor">Minor units</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                aria-label="Discount value"
                value={couponValue}
                onChange={(e) => setCouponValue(e.target.value)}
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2 text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] shrink-0 rounded-md bg-[var(--cd-accent)] px-3 text-xs font-medium text-white"
              >
                Create
              </button>
            </div>
          </form>
          <ul className="divide-y divide-[var(--cd-border)] text-xs">
            {coupons.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2">
                <span className="font-mono font-semibold text-[var(--cd-text)]">{c.code}</span>
                <span className="text-[var(--cd-text-muted)]">
                  {c.discount_value}
                  {c.discount_type === 'percent' ? '%' : ' minor'} · {c.redemptions_count} redeemed
                </span>
              </li>
            ))}
          </ul>
        </SurfaceCard>
      </div>

      {refundTarget ? (
        <ConfirmDialog
          open
          title={`Refund ${refundTarget.number}?`}
          description={`Issue a refund to ${refundTarget.tenant_name} (max ${formatMasterMoney(refundTarget.total_minor, refundTarget.currency)}).`}
          confirmLabel="Confirm refund"
          variant="danger"
          loading={busy}
          disabled={
            !refundReason.trim() ||
            (() => {
              const parsed = parseMoneyToMinor(refundAmount, refundTarget.currency);
              return parsed === null || parsed <= 0 || parsed > refundTarget.total_minor;
            })()
          }
          onConfirm={async () => {
            const amountMinor = parseMoneyToMinor(refundAmount, refundTarget.currency);
            const reason = refundReason.trim();
            if (amountMinor === null || amountMinor <= 0 || !reason) return;
            setBusy(true);
            setError(null);
            try {
              await authedFetch(`/admin/v1/invoices/${refundTarget.id}/refund`, {
                method: 'POST',
                body: { amount_minor: amountMinor, reason },
              });
              setMessage(
                `Refunded ${formatMasterMoney(amountMinor, refundTarget.currency)} for ${refundTarget.number}.`,
              );
              setRefundTarget(null);
              await load();
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : 'Refund failed');
            } finally {
              setBusy(false);
            }
          }}
          onClose={() => setRefundTarget(null)}
        >
          <div className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="sa-refund-amt"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Amount ({refundTarget.currency})
              </label>
              <input
                id="sa-refund-amt"
                type="text"
                inputMode="decimal"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="sa-refund-reason"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Reason (required)
              </label>
              <input
                id="sa-refund-reason"
                type="text"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Reason for refund"
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
          </div>
        </ConfirmDialog>
      ) : null}
    </MasterShell>
  );
}
