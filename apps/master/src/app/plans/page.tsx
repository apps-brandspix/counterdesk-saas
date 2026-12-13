'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform } from '@counterdesk/contracts/permissions';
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
      <p className="mb-4 text-xs text-[var(--cd-text-muted)]">
        Limits are editable without a release. New prices apply to new subscribers only.
      </p>

      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <div
            key={p.id}
            className="flex flex-col justify-between gap-4 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5"
          >
            <div>
              <h2 className="text-base font-semibold">{p.name}</h2>
              <p className="mt-1 font-mono text-xl font-semibold">
                {p.price_monthly_minor > 0 ? (
                  <>
                    {formatMasterMoney(p.price_monthly_minor, p.currency)}{' '}
                    <span className="text-xs font-normal text-[var(--cd-text-muted)]">/ month</span>
                  </>
                ) : (
                  <span className="text-sm text-[var(--cd-text-muted)]">Price not set</span>
                )}
              </p>
              <dl className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[var(--cd-text-muted)]">Staff users</dt>
                  <dd className="font-mono">{p.limits.max_users ?? 'Unlimited'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--cd-text-muted)]">Appointments / month</dt>
                  <dd className="font-mono">
                    {p.limits.max_appointments_per_month ?? 'Unlimited'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--cd-text-muted)]">Open service cards</dt>
                  <dd className="font-mono">{p.limits.max_open_cards ?? 'Unlimited'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--cd-text-muted)]">Trial</dt>
                  <dd className="font-mono">{p.trial_days} days</dd>
                </div>
              </dl>
            </div>
            {canManage ? (
              <button
                type="button"
                onClick={() => startEdit(p)}
                className="min-h-[38px] rounded-md border border-[var(--cd-border)] px-3 text-xs font-medium hover:bg-[var(--cd-surface-muted)]"
              >
                Edit limits &amp; price
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="mt-6 max-w-lg rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5"
        >
          <h3 className="mb-3 text-sm font-semibold">Edit {editing.name}</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="plan-monthly-price" className="mb-1 block text-[var(--cd-text-muted)]">
                Monthly price ({editing.currency})
              </label>
              <input
                id="plan-monthly-price"
                type="text"
                inputMode="decimal"
                value={monthlyRupees}
                onChange={(e) => setMonthlyRupees(e.target.value)}
                className="min-h-[48px] w-full rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono"
              />
            </div>
            <div>
              <label htmlFor="plan-max-users" className="mb-1 block text-[var(--cd-text-muted)]">
                Max users (blank = unlimited)
              </label>
              <input
                id="plan-max-users"
                type="number"
                min={1}
                value={maxUsers}
                onChange={(e) => setMaxUsers(e.target.value)}
                className="min-h-[38px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-[var(--cd-text-muted)]">
                Max appointments/mo
              </label>
              <input
                type="number"
                min={1}
                value={maxAppts}
                onChange={(e) => setMaxAppts(e.target.value)}
                className="min-h-[38px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-[var(--cd-text-muted)]">Max open cards</label>
              <input
                type="number"
                min={1}
                value={maxCards}
                onChange={(e) => setMaxCards(e.target.value)}
                className="min-h-[38px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono"
              />
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              className="min-h-[38px] rounded-md bg-[var(--cd-accent)] px-4 text-xs font-medium text-white"
            >
              Save changes
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="min-h-[38px] rounded-md border border-[var(--cd-border)] px-4 text-xs"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </MasterShell>
  );
}
