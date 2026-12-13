'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, MessageSquareText, Search, ShieldAlert } from 'lucide-react';
import { StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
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
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-white hover:bg-[var(--cd-accent-hover)]"
        >
          <MessageSquareText className="h-4 w-4" />
          Write support note
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {!data ? (
        <p className="text-sm text-[var(--cd-text-muted)]">Loading support desk...</p>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Helpdesk Triage Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <strong>{tenants.length}</strong> registered businesses
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong>{data.metrics.active_tenants}</strong> active
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong>{data.metrics.trials_ending_soon}</strong> trials ending soon
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong>{data.metrics.past_due_tenants + data.metrics.suspended_tenants}</strong>{' '}
                flagged
              </span>
            </div>
            <StatusPill tone="blue">Read-only 30m impersonation enabled</StatusPill>
          </div>

          {/* Split Helpdesk Console: Left 7/12 Business Directory Lookup, Right 5/12 Escalations & Log */}
          <div className="grid gap-4 lg:grid-cols-12">
            <SurfaceCard className="flex flex-col gap-3 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                  <Building2 className="h-4 w-4 text-[var(--cd-text-muted)]" />
                  Business lookup &amp; impersonation
                </h2>
                <Link
                  href={links.tenants}
                  className="text-xs font-medium text-[var(--cd-accent-text)] underline"
                >
                  Full directory
                </Link>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cd-text-muted)]" />
                <input
                  type="search"
                  aria-label="Filter businesses by name, email or phone"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search business name, owner email, or phone..."
                  className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] pl-9 pr-3 text-xs"
                />
              </div>
              <div
                tabIndex={0}
                role="region"
                aria-label="Support business directory"
                className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
              >
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--cd-border)] text-[var(--cd-text-muted)]">
                      <th className="py-2 pr-3">Business</th>
                      <th className="py-2 pr-3">Owner contact</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTenants.slice(0, 8).map((t) => (
                      <tr key={t.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-[var(--cd-text)]">{t.name}</p>
                          <p className="text-[var(--cd-text-muted)]">
                            {t.business_type_label} · {t.plan_name ?? 'Trial'}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[var(--cd-text-muted)]">
                          {t.owner_phone ?? t.owner_email ?? '—'}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusPill tone={TENANT_TONE[t.status] ?? 'grey'}>{t.status}</StatusPill>
                        </td>
                        <td className="py-2.5">
                          <Link
                            href={`${links.tenants}/${t.id}`}
                            className="inline-flex min-h-[32px] items-center rounded border border-[var(--cd-border)] px-2.5 font-medium text-[var(--cd-text)] hover:border-[var(--cd-accent)]"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SurfaceCard>

            <div className="flex flex-col gap-4 lg:col-span-5">
              <SurfaceCard>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                    <ShieldAlert className="h-4 w-4 text-[var(--cd-text-muted)]" />
                    Accounts needing follow-up
                  </h2>
                </div>
                {data.needs_attention.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">No escalated tenant accounts.</p>
                ) : (
                  <ul className="divide-y divide-[var(--cd-border)]">
                    {data.needs_attention.map((t) => (
                      <li key={t.id} className="flex items-center justify-between py-2.5 text-sm">
                        <Link
                          href={`${links.tenants}/${t.id}`}
                          className="font-medium hover:underline"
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
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                    Support activity feed
                  </h2>
                  <Link
                    href={links.activity}
                    className="text-xs font-medium text-[var(--cd-accent-text)] underline"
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
