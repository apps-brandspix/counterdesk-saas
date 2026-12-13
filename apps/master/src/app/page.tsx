'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { StatTile, StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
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
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) {
      return;
    }
    authedFetch<OverviewResponse>(`/admin/v1/overview?range=${range}`)
      .then(setData)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Failed to load overview'),
      );
  }, [me, range, authedFetch]);

  return (
    <MasterShell
      title="Overview"
      primaryAction={
        <select
          aria-label="Date range"
          value={range}
          onChange={(e) => setRange(e.target.value as '7d' | '30d' | '90d')}
          className="min-h-[48px] rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs font-medium"
        >
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
        </select>
      }
    >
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
            <StatTile
              label="Active tenants"
              value={data.metrics.active_tenants}
              sublabel={`+${data.metrics.new_this_week} this week`}
            />
            <StatTile
              label="On trial"
              value={data.metrics.trial_tenants}
              sublabel={`${data.metrics.trials_ending_soon} end within 3 days`}
            />
            <StatTile
              label="MRR"
              value={formatMasterMoney(data.metrics.mrr_minor)}
              sublabel={`${data.metrics.suspended_tenants} suspended`}
            />
            <StatTile
              label="Past due"
              value={data.metrics.past_due_tenants}
              sublabel={`${data.metrics.failed_payments} failed payments (30d)`}
            />
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard>
              <h2 className="mb-3 text-sm font-semibold">Plan mix</h2>
              {data.plan_mix.length > 0 ? (
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.plan_mix}>
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="var(--cd-accent)" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-xs text-[var(--cd-text-muted)]">No plan data yet.</p>
              )}
            </SurfaceCard>

            <SurfaceCard>
              <h2 className="mb-3 text-sm font-semibold">Needs attention</h2>
              {data.needs_attention.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">All tenants healthy.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {data.needs_attention.map((t) => {
                    const reason =
                      t.status === 'past_due'
                        ? { label: 'Payment past due', tone: 'red' as PillTone }
                        : t.status === 'suspended'
                          ? { label: 'Suspended', tone: 'red' as PillTone }
                          : { label: 'Trial ending soon', tone: 'amber' as PillTone };
                    return (
                      <li key={t.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="min-w-0">
                          <Link href={`/tenants/${t.id}`} className="font-medium hover:underline">
                            {t.name}
                          </Link>
                          <div className="mt-1">
                            <StatusPill tone={reason.tone}>{reason.label}</StatusPill>
                          </div>
                        </div>
                        <Link
                          href={`/tenants/${t.id}`}
                          className="rounded-full border border-[var(--cd-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--cd-surface-muted)]"
                        >
                          Open
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SurfaceCard>
          </section>
        </div>
      )}
    </MasterShell>
  );
}
