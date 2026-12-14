'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Input, ListCard, Select, StatusPill, SurfaceCard } from '@counterdesk/ui';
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
          <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
            Invoice refunds
          </h2>
          <div
            tabIndex={0}
            role="region"
            aria-label="Refundable invoices"
            className="flex flex-col gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            {invoices.map((inv) => (
              <ListCard
                key={inv.id}
                title={<span className="font-mono">{inv.number}</span>}
                subtitle={inv.tenant_name}
                metric={formatMasterMoney(inv.total_minor, inv.currency)}
                metricSublabel={inv.status}
                action={
                  inv.status === 'paid' ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setRefundTarget(inv);
                        setRefundAmount(minorToInput(inv.total_minor, inv.currency));
                        setRefundReason('');
                      }}
                      className="min-h-[38px] px-3.5 text-xs"
                    >
                      Refund
                    </Button>
                  ) : null
                }
              />
            ))}
          </div>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">Promotional coupons</h2>
          <form onSubmit={handleCreateCoupon} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <Input
              required
              aria-label="Coupon code"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="LAUNCH25"
              className="uppercase sm:col-span-2"
            />
            <Select
              aria-label="Discount type"
              value={couponType}
              onChange={(e) => setCouponType(e.target.value as 'percent' | 'fixed_minor')}
            >
              <option value="percent">% Off</option>
              <option value="fixed_minor">Minor units</option>
            </Select>
            <div className="flex gap-2">
              <Input
                type="number"
                min={1}
                aria-label="Discount value"
                value={couponValue}
                onChange={(e) => setCouponValue(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" variant="primary" className="shrink-0">
                Create
              </Button>
            </div>
          </form>
          <ul className="flex flex-col gap-2 text-xs">
            {coupons.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between rounded-[16px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5"
              >
                <span className="font-mono font-semibold text-[var(--cd-text)]">{c.code}</span>
                <div className="flex items-center gap-2">
                  <span className="text-[var(--cd-text-muted)]">
                    {c.discount_value}
                    {c.discount_type === 'percent' ? '%' : ' minor'} · {c.redemptions_count} redeemed
                  </span>
                  <StatusPill tone={c.active ? 'green' : 'grey'}>
                    {c.active ? 'Active' : 'Inactive'}
                  </StatusPill>
                </div>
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
              <Input
                id="sa-refund-amt"
                type="text"
                inputMode="decimal"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="sa-refund-reason"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Reason (required)
              </label>
              <Input
                id="sa-refund-reason"
                type="text"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Reason for refund"
              />
            </div>
          </div>
        </ConfirmDialog>
      ) : null}
    </MasterShell>
  );
}
