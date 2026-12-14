'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform } from '@counterdesk/contracts/permissions';
import { Button, Input, SurfaceCard, TiltedLabelTag } from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { formatMasterMoney, minorToInput, parseMoneyToMinor } from '../../lib/admin-api';
import { useMasterAuth } from '../../lib/master-auth-context';

interface PlanRow {
  id: string;
  code: string;
  name: string;
  price_monthly_minor: number;
  price_yearly_minor: number;
  currency: string;
  trial_days: number;
  limits: {
    max_users?: number | null;
    max_appointments_per_month?: number | null;
    max_open_cards?: number | null;
  };
}

export default function MasterPlansPage() {
  const { me, authedFetch } = useMasterAuth();
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [editing, setEditing] = useState<PlanRow | null>(null);
  const [monthlyRupees, setMonthlyRupees] = useState('');
  const [maxUsers, setMaxUsers] = useState('');
  const [maxAppts, setMaxAppts] = useState('');
  const [maxCards, setMaxCards] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    try {
      const res = await authedFetch<{ items: PlanRow[] }>('/admin/v1/plans');
      setPlans(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load plans');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = (plan: PlanRow) => {
    setEditing(plan);
    setMonthlyRupees(minorToInput(plan.price_monthly_minor, plan.currency));
    setMaxUsers(plan.limits.max_users === null || plan.limits.max_users === undefined ? '' : String(plan.limits.max_users));
    setMaxAppts(
      plan.limits.max_appointments_per_month === null || plan.limits.max_appointments_per_month === undefined
        ? ''
        : String(plan.limits.max_appointments_per_month),
    );
    setMaxCards(
      plan.limits.max_open_cards === null || plan.limits.max_open_cards === undefined
        ? ''
        : String(plan.limits.max_open_cards),
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    const priceMonthlyMinor =
      monthlyRupees.trim() === '' ? 0 : parseMoneyToMinor(monthlyRupees, editing.currency);
    if (priceMonthlyMinor === null) {
      setError('Enter a valid non-negative price with up to 2 decimal places.');
      return;
    }
    try {
      await authedFetch(`/admin/v1/plans/${editing.id}`, {
        method: 'PATCH',
        body: {
          price_monthly_minor: priceMonthlyMinor,
          limits: {
            max_users: maxUsers.trim() ? Number(maxUsers) : null,
            max_appointments_per_month: maxAppts.trim() ? Number(maxAppts) : null,
            max_open_cards: maxCards.trim() ? Number(maxCards) : null,
          },
        },
      });
      setEditing(null);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update plan');
    }
  };

  const canManage = me ? canPlatform(me.platform_user.role, 'plans.manage') : false;

  return (
    <MasterShell title="Plans & pricing">
      <SurfaceCard tone="blush" className="mb-5 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <TiltedLabelTag tone="burgundy">Live Plan Catalog</TiltedLabelTag>
          <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold">
            Pricing tiers &amp;{' '}
            <span className="font-[family-name:var(--cd-font-serif)] font-normal italic">
              editable
            </span>{' '}
            limits
          </h2>
          <p className="mt-1 text-xs opacity-85">
            Limits are editable without a release. New prices apply to new subscribers only.
          </p>
        </div>
      </SurfaceCard>

      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <SurfaceCard
            key={p.id}
            className="flex flex-col justify-between gap-4 p-6"
          >
            <div>
              <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-[var(--cd-text)]">
                {p.name}
              </h2>
              <p className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-bold tabular-nums text-[var(--cd-text)]">
                {p.price_monthly_minor > 0 ? (
                  <>
                    {formatMasterMoney(p.price_monthly_minor, p.currency)}{' '}
                    <span className="text-xs font-normal text-[var(--cd-text-muted)]">/ month</span>
                  </>
                ) : (
                  <span className="text-sm text-[var(--cd-text-muted)]">Price not set</span>
                )}
              </p>
              <dl className="mt-4 space-y-2 rounded-[16px] bg-[var(--cd-surface-muted)] p-3.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[var(--cd-text-muted)]">Staff users</dt>
                  <dd className="font-mono font-semibold">{p.limits.max_users ?? 'Unlimited'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--cd-text-muted)]">Appointments / month</dt>
                  <dd className="font-mono font-semibold">
                    {p.limits.max_appointments_per_month ?? 'Unlimited'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--cd-text-muted)]">Open service cards</dt>
                  <dd className="font-mono font-semibold">{p.limits.max_open_cards ?? 'Unlimited'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--cd-text-muted)]">Trial</dt>
                  <dd className="font-mono font-semibold">{p.trial_days} days</dd>
                </div>
              </dl>
            </div>
            {canManage ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => startEdit(p)}
                className="w-full"
              >
                Edit limits &amp; price
              </Button>
            ) : null}
          </SurfaceCard>
        ))}
      </div>

      {editing ? (
        <SurfaceCard className="mt-6 max-w-lg p-6">
          <form onSubmit={handleSave}>
            <h3 className="mb-4 font-[family-name:var(--cd-font-display)] text-base font-bold">
              Edit {editing.name}
            </h3>
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <label htmlFor="plan-monthly-price" className="mb-1 block text-[var(--cd-text-muted)]">
                  Monthly price ({editing.currency})
                </label>
                <Input
                  id="plan-monthly-price"
                  type="text"
                  inputMode="decimal"
                  value={monthlyRupees}
                  onChange={(e) => setMonthlyRupees(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <label htmlFor="plan-max-users" className="mb-1 block text-[var(--cd-text-muted)]">
                  Max users (blank = unlimited)
                </label>
                <Input
                  id="plan-max-users"
                  type="number"
                  min={1}
                  value={maxUsers}
                  onChange={(e) => setMaxUsers(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-[var(--cd-text-muted)]">
                  Max appointments/mo
                </label>
                <Input
                  type="number"
                  min={1}
                  value={maxAppts}
                  onChange={(e) => setMaxAppts(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-[var(--cd-text-muted)]">Max open cards</label>
                <Input
                  type="number"
                  min={1}
                  value={maxCards}
                  onChange={(e) => setMaxCards(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <Button type="submit" variant="primary" withArrow>
                Save changes
              </Button>
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </SurfaceCard>
      ) : null}
    </MasterShell>
  );
}
