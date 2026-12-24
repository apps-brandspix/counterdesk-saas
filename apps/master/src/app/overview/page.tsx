'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Building2,
  Sparkles,
} from 'lucide-react';
import {
  ErrorBanner,
  LoadingRows,
  StatTile,
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { formatMasterMoney } from '../../lib/admin-api';
import { useMasterAuth } from '../../lib/master-auth-context';

interface OverviewResponse {
  metrics: {
    total_tenants: number;
    active_tenants: number;
    trial_tenants: number;
    past_due_tenants: number;
    suspended_tenants: number;
    trials_ending_soon: number;
    new_this_week: number;
    mrr_minor: number;
    active_subscriptions: number;
  };
  plan_mix: Array<{
    code: string;
    name: string;
    count: number;
  }>;
  needs_attention: Array<{
    id: string;
    name: string;
    status: string;
    plan_name: string | null;
    reason: string;
  }>;
}

export default function MasterOverviewPage() {
  const { me, authedFetch } = useMasterAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch<OverviewResponse>('/admin/v1/overview');
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load overview');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const m = data?.metrics;

  return (
    <MasterShell
      title="Overview"
      primaryAction={
        <Link
          href="/tenants"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--cd-accent)] px-5 text-sm font-semibold text-white shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5"
        >
          <span>Manage Shops</span>
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void load()} />
        </div>
      ) : null}

      {loading && !data ? (
        <LoadingRows count={5} />
      ) : m ? (
        <div className="flex flex-col gap-5">
          <SurfaceCard tone="dark" className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div>
              <TiltedLabelTag tone="blush">Live Platform Pulse</TiltedLabelTag>
              <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-white sm:text-3xl">
                {m.total_tenants} registered{' '}
                <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-soft)]">
                  businesses
                </span>
              </h2>
              <p className="mt-1 text-xs text-white/75">
                {m.active_subscriptions} active subscriptions · {m.new_this_week} new this week ·{' '}
                {m.trials_ending_soon} trials ending in 3 days
              </p>
            </div>
            <div className="rounded-[24px] border border-white/15 bg-white/10 px-5 py-3.5 text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cd-accent-soft)]">
                Monthly Recurring Revenue
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white sm:text-3xl">
                {formatMasterMoney(m.mrr_minor, 'INR')}
              </p>
            </div>
          </SurfaceCard>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Active shops"
              value={m.active_tenants}
              sublabel="Billing or active trial"
              tone="sage"
            />
            <StatTile
              label="In 14-day trial"
              value={m.trial_tenants}
              sublabel={`${m.trials_ending_soon} ending in 3 days`}
              tone="warm"
            />
            <StatTile
              label="Past due"
              value={m.past_due_tenants}
              sublabel="Payment retry window"
              tone="peach"
            />
            <StatTile
              label="Suspended"
              value={m.suspended_tenants}
              sublabel="Read-only restricted"
              tone="blush"
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="font-[family-name:var(--cd-font-display)] text-lg font-bold">
                  Plan distribution
                </h3>
                <Sparkles className="h-4 w-4 text-[var(--cd-accent)]" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-3">
                {(data?.plan_mix ?? []).map((p) => {
                  const pct = m.total_tenants > 0 ? Math.round((p.count / m.total_tenants) * 100) : 0;
                  return (
                    <div key={p.code} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>{p.name}</span>
                        <span className="font-mono text-[var(--cd-text-muted)]">
                          {p.count} {p.count === 1 ? 'shop' : 'shops'} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-[var(--cd-surface-muted)]">
                        <div
                          className="h-full rounded-full bg-[var(--cd-accent)] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="font-[family-name:var(--cd-font-display)] text-lg font-bold">
                  Needs attention
                </h3>
                <Building2 className="h-4 w-4 text-[var(--cd-text-muted)]" aria-hidden="true" />
              </div>
              {data?.needs_attention.length ? (
                <ul className="flex flex-col gap-2">
                  {data.needs_attention.map((t) => (
                    <li key={t.id}>
                      <Link
                        href={`/tenants/${t.id}`}
                        className="flex items-center justify-between rounded-[18px] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] px-4 py-3 text-xs transition-colors hover:border-[var(--cd-accent)]"
                      >
                        <div>
                          <p className="font-bold text-[var(--cd-text)]">{t.name}</p>
                          <p className="text-[var(--cd-text-muted)]">
                            {t.plan_name ?? 'Trial'} · {t.reason}
                          </p>
                        </div>
                        <StatusPill tone={t.status === 'suspended' ? 'red' : 'amber'}>
                          {t.status}
                        </StatusPill>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No past-due or suspended shops right now.
                </p>
              )}
            </SurfaceCard>
          </div>
        </div>
      ) : null}
    </MasterShell>
  );
}
