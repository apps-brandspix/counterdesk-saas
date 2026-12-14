'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Avatar,
  ListCard,
  LoadingRows,
  SegmentedArcGauge,
  SparkleDivider,
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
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
        <div className="flex items-center gap-1 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] p-1 shadow-[var(--cd-shadow-card)]">
          {(['7d', '30d', '90d'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`min-h-[40px] rounded-full px-4 text-xs font-bold transition-colors ${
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
        <div className="mb-4 rounded-[22px] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {!data ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Ref 3 Burgundy + Blush Executive Hero + Fleet Share Gauge */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-[1.35fr_0.75fr]">
            <SurfaceCard
              tone="dark"
              className="flex flex-col justify-between gap-6 bg-[radial-gradient(circle_at_top_right,rgba(243,217,214,0.22),transparent_55%)] p-6 sm:p-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <TiltedLabelTag tone="blush">
                    Platform Control Tower · {range}
                  </TiltedLabelTag>
                  <h2 className="mt-4 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-white sm:text-4xl">
                    MRR{' '}
                    <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#F3D9D6]">
                      {formatMasterMoney(data.metrics.mrr_minor)}
                    </span>
                  </h2>
                  <p className="mt-1.5 text-xs text-white/80">
                    {totalBusinesses} businesses registered · +{data.metrics.new_this_week} new this
                    week · {formatMasterMoney(totalInvoicedMinor)} recent invoices
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={links.tenants}
                    className="inline-flex min-h-[44px] items-center rounded-full bg-white/14 px-4 text-xs font-semibold text-white hover:bg-white/22"
                  >
                    Businesses
                  </Link>
                  <Link
                    href={links.subscriptions}
                    className="inline-flex min-h-[44px] items-center rounded-full bg-[#F3D9D6] px-5 text-xs font-bold text-[#5C0E1D] shadow-sm transition-transform hover:-translate-y-0.5"
                  >
                    Subscriptions
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[22px] bg-white/12 p-4">
                  <p className="text-[11px] font-semibold text-white/75">Active paid</p>
                  <p className="mt-1 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-white">
                    {data.metrics.active_tenants}
                  </p>
                </div>
                <div className="rounded-[22px] bg-[#F3D9D6] p-4 text-[#5C0E1D]">
                  <p className="text-[11px] font-bold">In trial</p>
                  <p className="mt-1 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold">
                    {data.metrics.trial_tenants}
                  </p>
                </div>
                <div className="rounded-[22px] bg-white/12 p-4">
                  <p className="text-[11px] font-semibold text-white/75">Expiring soon</p>
                  <p className="mt-1 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-[#FF9A6B]">
                    {data.metrics.trials_ending_soon}
                  </p>
                </div>
                <div className="rounded-[22px] bg-white/12 p-4">
                  <p className="text-[11px] font-semibold text-white/75">Past due / Susp.</p>
                  <p className="mt-1 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-white">
                    {data.metrics.past_due_tenants + data.metrics.suspended_tenants}
                  </p>
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard tone="warm" className="flex flex-col justify-center p-6">
              <SegmentedArcGauge
                value={data.metrics.active_tenants}
                max={Math.max(
                  1,
                  data.metrics.active_tenants +
                    data.metrics.trial_tenants +
                    data.metrics.past_due_tenants +
                    data.metrics.suspended_tenants,
                )}
                displayValue={data.metrics.active_tenants}
                eyebrow="Paid fleet share"
                label="Active paid businesses"
                sublabel={`${data.metrics.failed_payments} failed payments`}
                tone="accent"
              />
            </SurfaceCard>
          </section>

          <SparkleDivider label="Plan Mix & Triage" />

          {/* Plan Distribution Analytics + Needs Attention Queue */}
          <div className="grid gap-5 lg:grid-cols-12">
            <SurfaceCard className="flex flex-col gap-3 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                  Plan distribution across tenants
                </h2>
                <Link
                  href={links.plans}
                  className="rounded-full bg-[var(--cd-surface-tinted)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)]"
                >
                  Edit plans
                </Link>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.plan_mix}>
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar
                      dataKey="count"
                      name="Tenants"
                      fill="#8B1A2E"
                      radius={[12, 12, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SurfaceCard>

            <SurfaceCard tone="blush" className="flex flex-col gap-3 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold">
                  Businesses needing attention
                </h2>
                <Link
                  href={links.tenants}
                  className="rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#8B1A2E] shadow-xs"
                >
                  All businesses
                </Link>
              </div>
              {data.needs_attention.length === 0 ? (
                <p className="rounded-[22px] bg-white/80 p-4 text-sm text-[#5C0E1D]">
                  No expiring trials or past-due accounts right now.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {data.needs_attention.map((t) => (
                    <Link key={t.id} href={`${links.tenants}/${t.id}`} className="block">
                      <ListCard
                        leading={<Avatar name={t.name} size="sm" tone="blush" />}
                        title={t.name}
                        subtitle={t.plan_name ?? 'Trial'}
                        action={
                          <StatusPill tone={TENANT_TONE[t.status] ?? 'grey'}>{t.status}</StatusPill>
                        }
                      />
                    </Link>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>

          {/* Recent Platform Invoices + Platform Audit Activity */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="flex flex-col gap-3 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                  Recent invoices
                </h2>
                <Link
                  href={links.billing}
                  className="text-xs font-bold text-[var(--cd-accent-text)] hover:underline"
                >
                  Open billing
                </Link>
              </div>
              {recentInvoices.length === 0 ? (
                <SurfaceCard>
                  <p className="text-sm text-[var(--cd-text-muted)]">No invoices yet.</p>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {recentInvoices.slice(0, 5).map((inv) => (
                    <ListCard
                      key={inv.id}
                      title={<span className="font-mono">{inv.number}</span>}
                      subtitle={inv.tenant_name}
                      metric={formatMasterMoney(inv.total_minor, inv.currency)}
                      metricSublabel={inv.status}
                      action={
                        <StatusPill tone={inv.status === 'paid' ? 'green' : 'blue'}>
                          {inv.status}
                        </StatusPill>
                      }
                    />
                  ))}
                </div>
              )}
            </div>

            <SurfaceCard className="lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                  Recent platform activity
                </h2>
                <Link
                  href={links.auditLog}
                  className="text-xs font-bold text-[var(--cd-accent-text)] hover:underline"
                >
                  Full audit log
                </Link>
              </div>
              {recentAudit.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No platform activity logged yet.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {recentAudit.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 rounded-[18px] bg-[var(--cd-surface-warm)] px-4 py-3 text-xs"
                    >
                      <span className="truncate font-mono font-bold text-[var(--cd-text)]">
                        {entry.action}
                      </span>
                      <span className="shrink-0 font-mono text-[var(--cd-text-muted)]">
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
