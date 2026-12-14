'use client';

import React, { useEffect, useState } from 'react';
import { ListCard, StatusPill, SurfaceCard } from '@counterdesk/ui';
import { MasterShell } from '../../../components/master-shell';
import { useMasterAuth } from '../../../lib/master-auth-context';

interface AuditEntry {
  id: string;
  actor_type: string;
  action: string;
  target_type: string;
  created_at: string;
}

export default function FinanceActivityPage() {
  const { me, authedFetch } = useMasterAuth();
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [filter, setFilter] = useState<'finance' | 'all'>('finance');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    setError(null);
    authedFetch<{ items: AuditEntry[] }>('/admin/v1/audit-log?limit=60')
      .then((res) => setRows(res.items))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Failed to load finance activity'),
      );
  }, [me, authedFetch]);

  const displayed =
    filter === 'all'
      ? rows
      : rows.filter(
          (r) =>
            r.action.includes('invoice') ||
            r.action.includes('refund') ||
            r.action.includes('coupon') ||
            r.action.includes('subscription') ||
            r.action.includes('webhook'),
        );

  return (
    <MasterShell
      title="Finance activity"
      primaryAction={
        <div className="flex gap-1 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setFilter('finance')}
            className={`min-h-[34px] rounded-full px-3 font-medium ${
              filter === 'finance' ? 'bg-[var(--cd-accent)] text-white' : 'text-[var(--cd-text-muted)]'
            }`}
          >
            Financial actions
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

      <div
        tabIndex={0}
        role="region"
        aria-label="Finance activity log"
        className="grid grid-cols-1 gap-3 md:grid-cols-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
      >
        {displayed.length === 0 ? (
          <SurfaceCard className="md:col-span-2">
            <p className="text-center text-sm text-[var(--cd-text-muted)]">
              No financial audit entries recorded yet.
            </p>
          </SurfaceCard>
        ) : (
          displayed.map((r) => (
            <ListCard
              key={r.id}
              title={<span className="font-mono text-sm">{r.action}</span>}
              subtitle={`Target: ${r.target_type}`}
              metric={String(r.created_at).slice(11, 19)}
              metricSublabel={String(r.created_at).slice(0, 10)}
              action={<StatusPill tone="grey">{r.actor_type}</StatusPill>}
            />
          ))
        )}
      </div>
    </MasterShell>
  );
}
