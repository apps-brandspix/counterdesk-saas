'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { canPlatform } from '@counterdesk/contracts/permissions';
import { StatusPill, type PillTone } from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';

interface SubscriptionRow {
  id: string;
  tenant_id: string;
  tenant_name: string;
  plan_id: string;
  plan_code: string;
  plan_name: string;
  billing_period: string;
  status: 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled';
  gateway: string;
  current_period_end: string | null;
}

interface PlanOption {
  id: string;
  code: string;
  name: string;
}

const SUB_TONES: Record<string, PillTone> = {
  active: 'green',
  trial: 'blue',
  past_due: 'amber',
  suspended: 'red',
  cancelled: 'grey',
};

export default function MasterSubscriptionsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [subs, setSubs] = useState<SubscriptionRow[]>([]);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [editing, setEditing] = useState<SubscriptionRow | null>(null);
  const [nextPlanId, setNextPlanId] = useState('');
  const [nextStatus, setNextStatus] = useState<SubscriptionRow['status']>('active');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me || !canPlatform(me.platform_user.role, 'billing.view')) {
      return;
    }
    try {
      const [subRes, planRes] = await Promise.all([
        authedFetch<{ items: SubscriptionRow[] }>('/admin/v1/subscriptions'),
        authedFetch<{ items: PlanOption[] }>('/admin/v1/plans'),
      ]);
      setSubs(subRes.items);
      setPlans(planRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load subscriptions');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const role = me?.platform_user.role;
  const canManage = role ? canPlatform(role, 'billing.manage') : false;

  const filtered =
    statusFilter === 'all' ? subs : subs.filter((s) => s.status === statusFilter);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !canManage) {
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/admin/v1/subscriptions/${editing.id}`, {
        method: 'PATCH',
        body: {
          plan_id: nextPlanId || undefined,
          status: nextStatus,
        },
      });
      setMessage(`Updated subscription for ${editing.tenant_name}.`);
      setEditing(null);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update subscription');
    } finally {
      setSaving(false);
    }
  };

  if (me && !canPlatform(me.platform_user.role, 'billing.view')) {
    return (
      <MasterShell title="Subscriptions">
        <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 text-sm">
          <h2 className="font-semibold">Access restricted</h2>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            Your platform role does not have permission to view subscriptions.
          </p>
        </div>
      </MasterShell>
    );
  }

  return (
    <MasterShell title="Subscriptions">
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

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['all', 'active', 'trial', 'past_due', 'suspended', 'cancelled'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`min-h-[40px] rounded-full border px-3.5 text-xs font-medium capitalize ${
              statusFilter === st
                ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]'
                : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="Subscriptions table"
        className="overflow-x-auto rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--cd-border)] text-[var(--cd-text-muted)]">
              <th className="px-4 py-3">Business</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Billing</th>
              <th className="px-4 py-3">Gateway</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Period ends</th>
              {canManage ? <th className="px-4 py-3">Action</th> : null}
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                <td className="px-4 py-3 font-medium">
                  <Link href={`/tenants/${s.tenant_id}`} className="hover:underline">
                    {s.tenant_name}
                  </Link>
                </td>
                <td className="px-4 py-3">{s.plan_name}</td>
                <td className="px-4 py-3 capitalize">{s.billing_period}ly</td>
                <td className="px-4 py-3 uppercase">{s.gateway}</td>
                <td className="px-4 py-3">
                  <StatusPill tone={SUB_TONES[s.status] ?? 'grey'}>{s.status}</StatusPill>
                </td>
                <td className="px-4 py-3 font-mono text-[var(--cd-text-muted)]">
                  {s.current_period_end ? String(s.current_period_end).slice(0, 10) : '—'}
                </td>
                {canManage ? (
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(s);
                        setNextPlanId(s.plan_id);
                        setNextStatus(s.status);
                      }}
                      className="min-h-[36px] rounded border border-[var(--cd-border)] px-3 text-xs font-medium hover:bg-[var(--cd-surface-muted)]"
                    >
                      Manage
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && canManage ? (
        <form
          onSubmit={handleSave}
          className="mt-5 max-w-md rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-5"
        >
          <h2 className="mb-3 text-sm font-semibold">
            Update subscription · {editing.tenant_name}
          </h2>
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <label htmlFor="sub-plan" className="mb-1 block text-[var(--cd-text-muted)]">
                Plan
              </label>
              <select
                id="sub-plan"
                value={nextPlanId}
                onChange={(e) => setNextPlanId(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sub-status" className="mb-1 block text-[var(--cd-text-muted)]">
                Status
              </label>
              <select
                id="sub-status"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as SubscriptionRow['status'])}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
              >
                <option value="trial">trial</option>
                <option value="active">active</option>
                <option value="past_due">past_due</option>
                <option value="suspended">suspended</option>
                <option value="cancelled">cancelled</option>
              </select>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] rounded-md bg-[var(--cd-accent)] px-4 font-medium text-white"
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="min-h-[40px] rounded-md border border-[var(--cd-border)] px-4"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      ) : null}
    </MasterShell>
  );
}
