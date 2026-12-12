'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { MasterShell } from '../components/master-shell';
import { formatMasterMoney } from '../lib/admin-api';
import { useMasterAuth } from '../lib/master-auth-context';

interface OverviewResponse {
  metrics: {
    active_tenants: number;
    trial_tenants: number;
    past_due_tenants: number;
    suspended_tenants: number;
    trials_ending_soon: number;
    new_this_week: number;
    mrr_minor: number;
    failed_payments: number;
  };
  plan_mix: Array<{ code: string; name: string; count: number }>;
  needs_attention: Array<{
    id: string;
    name: string;
    status: string;
    plan_name: string | null;
    trial_ends_at: string | null;
  }>;
}

export default function MasterOverviewPage() {
  const { me, authedFetch } = useMasterAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) {
      return;
    }
    authedFetch<OverviewResponse>('/admin/v1/overview')
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Failed to load overview'),
      );
  }, [me, authedFetch]);

  return (
    <MasterShell title="Overview">
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {!data ? (
        <p className="text-sm text-[var(--cd-text-muted)]">Loading platform metrics...</p>
      ) : (
        <div className="flex flex-col gap-6">
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
              <p className="text-xs uppercase text-[var(--cd-text-muted)]">Active tenants</p>
              <p className="mt-1 font-mono text-2xl font-semibold">{data.metrics.active_tenants}</p>
              <p className="text-xs text-[var(--cd-text-muted)]">
                +{data.metrics.new_this_week} this week
              </p>
            </div>
            <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
              <p className="text-xs uppercase text-[var(--cd-text-muted)]">On trial</p>
              <p className="mt-1 font-mono text-2xl font-semibold">{data.metrics.trial_tenants}</p>
              <p className="text-xs text-[var(--cd-text-muted)]">
                {data.metrics.trials_ending_soon} end within 3 days
              </p>
            </div>
            <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
              <p className="text-xs uppercase text-[var(--cd-text-muted)]">MRR</p>
              <p className="mt-1 font-mono text-2xl font-semibold">
                {formatMasterMoney(data.metrics.mrr_minor)}
              </p>
              <p className="text-xs text-[var(--cd-text-muted)]">
                {data.metrics.suspended_tenants} suspended
              </p>
            </div>
            <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
              <p className="text-xs uppercase text-[var(--cd-text-muted)]">Past due</p>
              <p className="mt-1 font-mono text-2xl font-semibold">
                {data.metrics.past_due_tenants}
              </p>
              <p className="text-xs text-[var(--cd-text-muted)]">
                {data.metrics.failed_payments} failed payments (30d)
              </p>
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
              <h2 className="mb-3 text-sm font-semibold">Plan mix</h2>
              <div className="flex flex-col gap-3">
                {data.plan_mix.map((p) => {
                  const total = Math.max(
                    1,
                    data.plan_mix.reduce((sum, x) => sum + x.count, 0),
                  );
                  const pct = Math.round((p.count / total) * 100);
                  return (
                    <div key={p.code} className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{p.name}</span>
                        <span className="font-mono text-[var(--cd-text-muted)]">
                          {p.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--cd-border)]">
                        <div
                          className="h-full rounded-full bg-[var(--cd-accent)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4">
              <h2 className="mb-3 text-sm font-semibold">Needs attention</h2>
              {data.needs_attention.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">All tenants healthy.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {data.needs_attention.map((t) => (
                    <li key={t.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <p className="font-medium">{t.name}</p>
                        <p className="text-xs text-[var(--cd-text-muted)]">
                          {t.status} · {t.plan_name ?? 'Trial'}
                        </p>
                      </div>
                      <Link
                        href={`/tenants/${t.id}`}
                        className="rounded-md border border-[var(--cd-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--cd-surface-muted)]"
                      >
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </MasterShell>
  );
}
