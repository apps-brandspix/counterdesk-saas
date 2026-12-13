'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Avatar,
  RadialSegmentedGauge,
  StatTile,
  StatusPill,
  SurfaceCard,
  type PillTone,
} from '@counterdesk/ui';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MasterShell } from '../../components/master-shell';
import { formatMasterMoney } from '../../lib/admin-api';
import { useMasterAuth } from '../../lib/master-auth-context';
import { getMasterWorkspaceLinks } from '../../lib/master-routing';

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

interface AuditEntry {
  id: string;
  action: string;
  actor_type: string;
  target_type: string | null;
  created_at: string;
}

interface InvoiceSummary {
  id: string;
  number: string;
  tenant_name: string;
  total_minor: number;
  currency: string;
  status: string;
}

const TENANT_TONE: Record<string, PillTone> = {
  active: 'green',
  trial: 'blue',
  past_due: 'amber',
  suspended: 'red',
  cancelled: 'grey',
};

export default function SuperAdminOverviewPage() {
  const { me, authedFetch } = useMasterAuth();
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [totalBusinesses, setTotalBusinesses] = useState('0');
  const [recentAudit, setRecentAudit] = useState<AuditEntry[]>([]);
  const [recentInvoices, setRecentInvoices] = useState<InvoiceSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me || me.platform_user.role !== 'super_admin') {
      return;
    }
    setError(null);
    void Promise.all([
      authedFetch<OverviewResponse>(`/admin/v1/overview?range=${range}`),
      authedFetch<{ items: Array<{ id: string }>; next_cursor: string | null }>(
        '/admin/v1/tenants?limit=100',
      ),
      authedFetch<{ items: AuditEntry[] }>('/admin/v1/audit-log?limit=8'),
      authedFetch<{ items: InvoiceSummary[] }>('/admin/v1/invoices?limit=6'),
    ])
      .then(([overviewRes, tenantsRes, auditRes, invoicesRes]) => {
        setData(overviewRes);
        setTotalBusinesses(
          tenantsRes.next_cursor ? `${tenantsRes.items.length}+` : String(tenantsRes.items.length),
        );
        setRecentAudit(auditRes.items);
        setRecentInvoices(invoicesRes.items);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load platform overview');
      });
  }, [me, range, authedFetch]);

  if (!me) {
    return null;
  }

  const links = getMasterWorkspaceLinks(me.platform_user.role);
  const totalInvoicedMinor = recentInvoices.reduce((acc, inv) => acc + (inv.total_minor ?? 0), 0);

  return (
    <MasterShell
      title="Platform overview"
      primaryAction={
        <div className="flex items-center gap-1 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] p-1">
          {(['7d', '30d', '90d'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`min-h-[34px] rounded-full px-3 text-xs font-medium ${
                range === r
                  ? 'bg-[var(--cd-accent)] text-white'
                  : 'text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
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
          {/* Hero Gauge + KPI Bento Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr] xl:grid-cols-[360px_1fr]">
            <SurfaceCard tone="warm" className="flex flex-col justify-center">
              <RadialSegmentedGauge
                value={data.metrics.active_tenants}
                max={Math.max(
                  1,
                  data.metrics.active_tenants +
                    data.metrics.trial_tenants +
                    data.metrics.past_due_tenants +
                    data.metrics.suspended_tenants,
                )}
                displayValue={data.metrics.active_tenants}
                eyebrow="Tenant health"
                label="Active paid businesses"
                sublabel={`${data.metrics.trial_tenants} in trial · ${data.metrics.past_due_tenants} past due`}
                tone="accent"
              />
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <StatTile
                label="Total businesses"
                value={totalBusinesses}
                sublabel={`+${data.metrics.new_this_week} new this week`}
              />
              <StatTile
                label="Active businesses"
                value={data.metrics.active_tenants}
                sublabel={`Trials: ${data.metrics.trial_tenants}`}
              />
              <StatTile
                label="Trial businesses"
                value={data.metrics.trial_tenants}
                sublabel={`${data.metrics.trials_ending_soon} ending in 3 days`}
              />
              <StatTile
                label="Suspended businesses"
                value={data.metrics.suspended_tenants}
                sublabel={`Past due: ${data.metrics.past_due_tenants}`}
              />
            </div>
          </div>

          {/* Subscription Overview & Revenue Summary */}
          <div className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                  Subscription &amp; MRR summary
                </h2>
                <Link
                  href={links.subscriptions}
                  className="rounded-full bg-[var(--cd-surface-tinted)] px-3 py-1 text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  All subscriptions
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5">
                  <p className="text-xs text-[var(--cd-text-muted)]">MRR</p>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--cd-text)]">
                    {formatMasterMoney(data.metrics.mrr_minor)}
                  </p>
                </div>
                <div className="rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5">
                  <p className="text-xs text-[var(--cd-text-muted)]">Recent invoices</p>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--cd-text)]">
                    {formatMasterMoney(totalInvoicedMinor)}
                  </p>
                </div>
                <div className="rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5">
                  <p className="text-xs text-[var(--cd-text-muted)]">Failed payments</p>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--cd-text)]">
                    {data.metrics.failed_payments}
                  </p>
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                  Plan distribution
                </h2>
                <Link
                  href={links.plans}
                  className="rounded-full bg-[var(--cd-surface-tinted)] px-3 py-1 text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  Edit plans
                </Link>
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.plan_mix}>
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar
                      dataKey="count"
                      name="Tenants"
                      fill="#0E7A58"
                      radius={[8, 8, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfaceCard>
          </div>

          {/* Needs Attention & Recent Platform Activity */}
          <div className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                  Businesses needing attention
                </h2>
                <Link
                  href={links.tenants}
                  className="rounded-full bg-[var(--cd-surface-tinted)] px-3 py-1 text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  View all businesses
                </Link>
              </div>
              {data.needs_attention.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No expiring trials or past-due accounts right now.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.needs_attention.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3 text-sm"
                    >
                      <Link
                        href={`${links.tenants}/${t.id}`}
                        className="flex min-w-0 items-center gap-2.5 font-medium hover:underline"
                      >
                        <Avatar name={t.name} />
                        <span className="truncate">{t.name}</span>
                      </Link>
                      <StatusPill tone={TENANT_TONE[t.status] ?? 'grey'}>{t.status}</StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            <SurfaceCard>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                  Recent platform activity
                </h2>
                <Link
                  href={links.auditLog}
                  className="text-xs font-medium text-[var(--cd-accent-text)] underline"
                >
                  Full audit log
                </Link>
              </div>
              {recentAudit.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No platform activity logged yet.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {recentAudit.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <span className="truncate font-mono font-medium text-[var(--cd-text)]">
                        {entry.action}
                      </span>
                      <span className="shrink-0 text-[var(--cd-text-muted)]">
                        {String(entry.created_at).slice(0, 16).replace('T', ' ')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </div>
        </div>
      )}
    </MasterShell>
  );
}
