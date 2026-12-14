'use client';

import React, { useEffect, useState } from 'react';
import { ListCard, PillSearchBar, SurfaceCard, TiltedLabelTag } from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';

interface AuditRow {
  id: string;
  actor_type: string;
  actor_id: string | null;
  tenant_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  ip: string | null;
  created_at: string;
}

export default function MasterAuditLogPage() {
  const { me, authedFetch } = useMasterAuth();
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [tenantFilter, setTenantFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    const qs = tenantFilter.trim() ? `?tenant=${encodeURIComponent(tenantFilter.trim())}` : '';
    authedFetch<{ items: AuditRow[] }>(`/admin/v1/audit-log${qs}`)
      .then((res) => setRows(res.items))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Failed to load audit log'),
      );
  }, [me, tenantFilter, authedFetch]);

  return (
    <MasterShell title="Audit log">
      <SurfaceCard tone="blush" className="mb-5 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <TiltedLabelTag tone="burgundy">Immutable Governance Trail</TiltedLabelTag>
          <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold">
            Every platform action,{' '}
            <span className="font-[family-name:var(--cd-font-serif)] font-normal italic">
              verified
            </span>
          </h2>
        </div>
        <div className="w-full max-w-sm">
          <PillSearchBar
            ariaLabel="Filter by tenant UUID"
            value={tenantFilter}
            onChange={setTenantFilter}
            placeholder="Filter by tenant UUID"
          />
        </div>
      </SurfaceCard>

      {error ? (
        <div className="mb-4 rounded-[var(--cd-radius-md)] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <div
        tabIndex={0}
        role="region"
        aria-label="Audit log entries"
        className="grid grid-cols-1 gap-3 md:grid-cols-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
      >
        {rows.map((r) => (
          <ListCard
            key={r.id}
            title={<span className="font-mono text-sm">{r.action}</span>}
            subtitle={
              <span>
                Actor: {r.actor_type} {r.actor_id ? `(${r.actor_id.slice(0, 8)})` : ''} · Target:{' '}
                {r.target_type} {r.target_id ? `(${r.target_id.slice(0, 8)})` : ''}
              </span>
            }
            metric={String(r.created_at).slice(11, 19)}
            metricSublabel={String(r.created_at).slice(0, 10)}
            footer={<span className="font-mono text-[11px]">IP: {r.ip ?? '—'}</span>}
          />
        ))}
      </div>
    </MasterShell>
  );
}
