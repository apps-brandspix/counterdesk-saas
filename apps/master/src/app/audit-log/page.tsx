'use client';

import React, { useEffect, useState } from 'react';
import { PillSearchBar, SurfaceCard } from '@counterdesk/ui';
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
      <div className="mb-5 max-w-md">
        <PillSearchBar
          ariaLabel="Filter by tenant UUID"
          value={tenantFilter}
          onChange={setTenantFilter}
          placeholder="Filter by tenant UUID"
        />
      </div>

      {error ? (
        <div className="mb-4 rounded-[var(--cd-radius-md)] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <SurfaceCard className="overflow-hidden p-0">
        <div
          tabIndex={0}
          role="region"
          aria-label="Audit log table"
          className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]">
                <th className="px-4 py-3.5">Timestamp</th>
                <th className="px-4 py-3.5">Action</th>
                <th className="px-4 py-3.5">Actor</th>
                <th className="px-4 py-3.5">Target</th>
                <th className="px-4 py-3.5">IP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-[var(--cd-border)] last:border-b-0 hover:bg-[var(--cd-surface-muted)]">
                  <td className="px-4 py-3 font-mono">
                    {String(r.created_at).slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold">{r.action}</td>
                  <td className="px-4 py-3">
                    {r.actor_type} {r.actor_id ? `(${r.actor_id.slice(0, 8)})` : ''}
                  </td>
                  <td className="px-4 py-3">
                    {r.target_type} {r.target_id ? `(${r.target_id.slice(0, 8)})` : ''}
                  </td>
                  <td className="px-4 py-3 font-mono">{r.ip ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SurfaceCard>
    </MasterShell>
  );
}
