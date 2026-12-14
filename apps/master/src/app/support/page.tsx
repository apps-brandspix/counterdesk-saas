'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, MessageSquareText, ShieldAlert } from 'lucide-react';
import {
  Avatar,
  FilterChipRail,
  ListCard,
  LoadingRows,
  PillSearchBar,
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
  type PillTone,
} from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';
import { getMasterWorkspaceLinks } from '../../lib/master-routing';

interface SupportOverviewData {
  metrics: {
    active_tenants: number;
    trial_tenants: number;
    past_due_tenants: number;
    suspended_tenants: number;
    trials_ending_soon: number;
  };
  needs_attention: Array<{
    id: string;
    name: string;
    status: string;
    plan_name: string | null;
    trial_ends_at: string | null;
  }>;
}

interface TenantSearchItem {
  id: string;
  name: string;
  business_type_label: string;
  plan_name: string | null;
  status: string;
  owner_email: string | null;
  owner_phone: string | null;
}

interface AuditEntry {
  id: string;
  action: string;
  target_type: string | null;
  created_at: string;
}

const TENANT_TONE: Record<string, PillTone> = {
  active: 'green',
  trial: 'blue',
  past_due: 'amber',
  suspended: 'red',
  cancelled: 'grey',
};

export default function SupportOverviewPage() {
  const { me, authedFetch } = useMasterAuth();
  const [data, setData] = useState<SupportOverviewData | null>(null);
  const [tenants, setTenants] = useState<TenantSearchItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'past_due' | 'suspended' | 'trial' | 'active'>('all');
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me || me.platform_user.role !== 'support') {
      return;
    }
    setError(null);
    void Promise.all([
      authedFetch<SupportOverviewData>('/admin/v1/overview?range=30d'),
      authedFetch<{ items: TenantSearchItem[] }>('/admin/v1/tenants?limit=50'),
      authedFetch<{ items: AuditEntry[] }>('/admin/v1/audit-log?limit=10'),
    ])
      .then(([overviewRes, tenantsRes, auditRes]) => {
        setData(overviewRes);
        setTenants(tenantsRes.items);
        setAudit(auditRes.items);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load support workspace');
      });
  }, [me, authedFetch]);

  if (!me) {
    return null;
  }

  const links = getMasterWorkspaceLinks(me.platform_user.role);
  const filteredTenants = tenants.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      (t.owner_email ?? '').toLowerCase().includes(q) ||
      (t.owner_phone ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <MasterShell
      title="Support overview"
      primaryAction={
        <Link
          href={links.notes}
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full bg-[var(--cd-accent)] px-5 text-sm font-medium text-white hover:bg-[var(--cd-accent-hover)]"
        >
          <MessageSquareText className="h-4 w-4" />
          Write support note
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-[18px] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {!data ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Ref 3 Blush + Burgundy Merchant Triage Hero */}
          <SurfaceCard tone="blush" className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <TiltedLabelTag tone="burgundy">Merchant Helpdesk Console</TiltedLabelTag>
                <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[#5C0E1D] dark:text-white">
                  Instant lookup &amp;{' '}
                  <span className="font-[family-name:var(--cd-font-serif)] font-normal italic">
                    read-only
                  </span>{' '}
                  support triage
                </h2>
              </div>
              <StatusPill tone="blue">Read-only 30m impersonation enabled</StatusPill>
            </div>

            <div className="grid min-w-0 gap-3 lg:grid-cols-[1fr_auto] lg:items-center">
              <div className="min-w-0">
                <PillSearchBar
                  ariaLabel="Filter businesses by name, email or phone"
                  value={search}
                  onChange={setSearch}
                  placeholder="Search business name, owner email, or phone..."
                />
              </div>
              <div className="min-w-0">
                <FilterChipRail
                  ariaLabel="Filter businesses by status"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    { key: 'all', label: 'All', count: tenants.length },
                    { key: 'active', label: 'Active', count: data.metrics.active_tenants },
                    { key: 'trial', label: 'Trial', count: data.metrics.trial_tenants },
                    { key: 'past_due', label: 'Past due', count: data.metrics.past_due_tenants },
                    { key: 'suspended', label: 'Suspended', count: data.metrics.suspended_tenants },
                  ]}
                />
              </div>
            </div>
          </SurfaceCard>

          {/* Split Helpdesk Console with ListCards */}
          <div className="grid min-w-0 gap-5 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-3.5 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[var(--cd-text)]">
                  <Building2 className="h-5 w-5 text-[var(--cd-accent-text)]" aria-hidden="true" />
                  Business lookup &amp; impersonation ({filteredTenants.length})
                </h2>
                <Link
                  href={links.tenants}
                  className="rounded-full bg-[var(--cd-surface-tinted)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)]"
                >
                  Full directory
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {filteredTenants.slice(0, 8).map((t) => (
                  <ListCard
                    key={t.id}
                    leading={<Avatar name={t.name} tone="blush" />}
                    title={t.name}
                    subtitle={
                      <span>
                        {t.business_type_label} · {t.plan_name ?? 'Trial'}
                      </span>
                    }
                    footer={
                      <span className="font-mono text-[11px]">
                        {t.owner_phone ?? t.owner_email ?? '—'}
                      </span>
                    }
                    action={
                      <div className="flex items-center gap-2">
                        <StatusPill tone={TENANT_TONE[t.status] ?? 'grey'}>{t.status}</StatusPill>
                        <Link
                          href={`${links.tenants}/${t.id}`}
                          className="inline-flex min-h-[40px] items-center rounded-full bg-[var(--cd-accent)] px-4 text-xs font-bold text-white"
                        >
                          Inspect
                        </Link>
                      </div>
                    }
                  />
                ))}
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
              <SurfaceCard tone="warm">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                    <ShieldAlert className="h-4 w-4 text-[var(--cd-highlight-text)]" />
                    Accounts needing follow-up
                  </h2>
                </div>
                {data.needs_attention.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">No escalated tenant accounts.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {data.needs_attention.map((t) => (
                      <li
                        key={t.id}
                        className="flex items-center justify-between rounded-[16px] bg-[var(--cd-surface)] p-3 text-sm shadow-[var(--cd-shadow-card)]"
                      >
                        <Link
                          href={`${links.tenants}/${t.id}`}
                          className="font-semibold hover:underline"
                        >
                          {t.name}
                        </Link>
                        <StatusPill tone={TENANT_TONE[t.status] ?? 'grey'}>{t.status}</StatusPill>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>

              <SurfaceCard>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                    Support activity feed
                  </h2>
                  <Link
                    href={links.activity}
                    className="text-xs font-semibold text-[var(--cd-accent-text)] hover:underline"
                  >
                    All activity
                  </Link>
                </div>
                {audit.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">No recent support events.</p>
                ) : (
                  <ul className="divide-y divide-[var(--cd-border)]">
                    {audit.slice(0, 6).map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <span className="truncate font-mono font-medium">{ev.action}</span>
                        <span className="shrink-0 text-[var(--cd-text-muted)]">
                          {String(ev.created_at).slice(0, 16).replace('T', ' ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>
            </div>
          </div>
        </div>
      )}
    </MasterShell>
  );
}
