'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { StatusPill, SurfaceCard } from '@counterdesk/ui';
import { MasterShell } from '../../../components/master-shell';
import { useMasterAuth } from '../../../lib/master-auth-context';

interface CouponRow {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed_minor';
  discount_value: number;
  redemptions_count: number;
  max_redemptions: number | null;
  active: boolean;
}

export default function FinanceCouponsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed_minor'>('percent');
  const [discountValue, setDiscountValue] = useState('20');
  const [maxRedemptions, setMaxRedemptions] = useState('100');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    setError(null);
    try {
      const res = await authedFetch<{ items: CouponRow[] }>('/admin/v1/coupons');
      setCoupons(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load coupons');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await authedFetch('/admin/v1/coupons', {
        method: 'POST',
        body: {
          code: code.trim().toUpperCase(),
          discount_type: discountType,
          discount_value: Number(discountValue),
          max_redemptions: maxRedemptions ? Number(maxRedemptions) : null,
        },
      });
      setCode('');
      setMessage('Coupon published.');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create coupon');
    } finally {
      setSaving(false);
    }
  };

  return (
    <MasterShell title="Coupons">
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
        <SurfaceCard>
          <h2 className="mb-3 text-sm font-semibold text-[var(--cd-text)]">Create coupon</h2>
          <form onSubmit={handleCreate} className="flex flex-col gap-3 text-xs">
            <div>
              <label htmlFor="coupon-code" className="mb-1 block text-[var(--cd-text-muted)]">
                Code
              </label>
              <input
                id="coupon-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="FESTIVE25"
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 uppercase"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="coupon-type" className="mb-1 block text-[var(--cd-text-muted)]">
                  Type
                </label>
                <select
                  id="coupon-type"
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed_minor')}
                  className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
                >
                  <option value="percent">Percentage (%)</option>
                  <option value="fixed_minor">Fixed minor units (paise)</option>
                </select>
              </div>
              <div>
                <label htmlFor="coupon-val" className="mb-1 block text-[var(--cd-text-muted)]">
                  Value
                </label>
                <input
                  id="coupon-val"
                  type="number"
                  min={1}
                  required
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
                />
              </div>
            </div>
            <div>
              <label htmlFor="coupon-max" className="mb-1 block text-[var(--cd-text-muted)]">
                Max redemptions
              </label>
              <input
                id="coupon-max"
                type="number"
                min={1}
                value={maxRedemptions}
                onChange={(e) => setMaxRedemptions(e.target.value)}
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] self-start rounded-md bg-[var(--cd-accent)] px-4 font-medium text-white hover:bg-[var(--cd-accent-hover)] disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Create coupon'}
            </button>
          </form>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">
            Active &amp; archived coupons ({coupons.length})
          </h2>
          {coupons.length === 0 ? (
            <p className="text-sm text-[var(--cd-text-muted)]">No coupons configured yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--cd-border)] text-xs">
              {coupons.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-mono font-semibold text-[var(--cd-text)]">{c.code}</p>
                    <p className="text-[var(--cd-text-muted)]">
                      {c.discount_value}
                      {c.discount_type === 'percent' ? '%' : ' minor'} off · {c.redemptions_count}
                      {c.max_redemptions ? `/${c.max_redemptions}` : ''} used
                    </p>
                  </div>
                  <StatusPill tone={c.active ? 'green' : 'grey'}>
                    {c.active ? 'Active' : 'Inactive'}
                  </StatusPill>
                </li>
              ))}
            </ul>
          )}
        </SurfaceCard>
      </div>
    </MasterShell>
  );
}
