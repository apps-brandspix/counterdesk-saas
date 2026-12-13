'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, MessageSquareText, ShieldAlert } from 'lucide-react';
import { StatTile, StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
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
  const [totalCount, setTotalCount] = useState(0);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me || me.platform_user.role !== 'support') {
      return;
    }
    setError(null);
    void Promise.all([
      authedFetch<SupportOverviewData>('/admin/v1/overview?range=30d'),
      authedFetch<{ items: Array<{ id: string }> }>('/admin/v1/tenants?limit=100'),
      authedFetch<{ items: AuditEntry[] }>('/admin/v1/audit-log?limit=10'),
    ])
      .then(([overviewRes, tenantsRes, auditRes]) => {
        setData(overviewRes);
        setTotalCount(tenantsRes.items.length);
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

  return (
    <MasterShell
      title="Support overview"
      primaryAction={
        <Link
          href={links.tenants}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-white hover:bg-[var(--cd-accent-hover)]"
        >
          <Building2 className="h-4 w-4" />
          Lookup business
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
        <div className="flex flex-col gap-6">
          <SurfaceCard className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-[var(--cd-text)]">
                  {me.platform_user.name} · Support Desk
                </p>
                <StatusPill tone="blue">Read-only impersonation enabled</StatusPill>
              </div>
              <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                Search tenant businesses, log internal support notes, reset user MFA/sessions, and
                start audited 30-minute read-only impersonation sessions.
              </p>
            </div>
            <Link
              href={links.notes}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Open Support Notes
            </Link>
          </SurfaceCard>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Total businesses" value={totalCount} sublabel="Searchable accounts" />
            <StatTile
              label="Active tenants"
              value={data.metrics.active_tenants}
              sublabel="In production"
            />
            <StatTile
              label="Trials ending soon"
              value={data.metrics.trials_ending_soon}
              sublabel={`${data.metrics.trial_tenants} active trials`}
            />
            <StatTile
              label="Accounts flagged"
              value={data.metrics.past_due_tenants + data.metrics.suspended_tenants}
              sublabel={`${data.metrics.past_due_tenants} past due · ${data.metrics.suspended_tenants} suspended`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                  <ShieldAlert className="h-4 w-4 text-[var(--cd-text-muted)]" />
                  Tenants needing support follow-up
                </h2>
                <Link
                  href={links.tenants}
                  className="text-xs font-medium text-[var(--cd-accent-text)] underline"
                >
                  All businesses
                </Link>
              </div>
              {data.needs_attention.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No escalated tenant accounts.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {data.needs_attention.map((t) => (
                    <li key={t.id} className="flex items-center justify-between py-2.5 text-sm">
                      <Link href={`${links.tenants}/${t.id}`} className="font-medium hover:underline">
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
                  Recent support &amp; platform events
                </h2>
                <Link
                  href={links.activity}
                  className="text-xs font-medium text-[var(--cd-accent-text)] underline"
                >
                  View activity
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
      )}
    </MasterShell>
  );
}
