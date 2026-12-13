'use client';

import React, { useEffect, useState } from 'react';
import { StatusPill, SurfaceCard } from '@counterdesk/ui';
import { MasterShell } from '../../../components/master-shell';
import { useMasterAuth } from '../../../lib/master-auth-context';

interface AuditEntry {
  id: string;
  actor_type: string;
  tenant_id: string | null;
  action: string;
  target_type: string;
  created_at: string;
}

export default function SupportActivityPage() {
  const { me, authedFetch } = useMasterAuth();
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [filter, setFilter] = useState<'all' | 'support'>('support');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    setError(null);
    authedFetch<{ items: AuditEntry[] }>('/admin/v1/audit-log?limit=60')
      .then((res) => setRows(res.items))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Failed to load support activity'),
      );
  }, [me, authedFetch]);

  const displayed =
    filter === 'all'
      ? rows
      : rows.filter(
          (r) =>
            r.action.includes('impersonat') ||
            r.action.includes('note') ||
            r.action.includes('reset') ||
            r.action.includes('login'),
        );

  return (
    <MasterShell
      title="Support activity"
      primaryAction={
        <div className="flex gap-1 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setFilter('support')}
            className={`min-h-[34px] rounded-full px-3 font-medium ${
              filter === 'support' ? 'bg-[var(--cd-accent)] text-white' : 'text-[var(--cd-text-muted)]'
            }`}
          >
            Support actions
          </button>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`min-h-[34px] rounded-full px-3 font-medium ${
              filter === 'all' ? 'bg-[var(--cd-accent)] text-white' : 'text-[var(--cd-text-muted)]'
            }`}
          >
            All audit events
          </button>
        </div>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <SurfaceCard className="overflow-hidden p-0">
        <div
          tabIndex={0}
          role="region"
          aria-label="Support activity log"
          className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
        >
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-bg)] text-[var(--cd-text-muted)]">
              <th className="px-4 py-2.5">When</th>
              <th className="px-4 py-2.5">Action</th>
              <th className="px-4 py-2.5">Actor</th>
              <th className="px-4 py-2.5">Target</th>
            </tr>
          </thead>
          <tbody>
            {displayed.map((r) => (
              <tr key={r.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                <td className="px-4 py-2.5 font-mono text-[var(--cd-text-muted)]">
                  {String(r.created_at).slice(0, 19).replace('T', ' ')}
                </td>
                <td className="px-4 py-2.5 font-mono font-medium text-[var(--cd-text)]">
                  {r.action}
                </td>
                <td className="px-4 py-2.5">
                  <StatusPill tone="grey">{r.actor_type}</StatusPill>
                </td>
                <td className="px-4 py-2.5 text-[var(--cd-text-muted)]">{r.target_type}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </SurfaceCard>
    </MasterShell>
  );
}
