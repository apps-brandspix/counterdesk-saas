'use client';

import React, { useEffect, useState } from 'react';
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
      <div className="mb-4 flex gap-2">
        <input
          aria-label="Filter by tenant UUID"
          value={tenantFilter}
          onChange={(e) => setTenantFilter(e.target.value)}
          placeholder="Filter by tenant UUID"
          className="min-h-[40px] w-full max-w-sm rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-xs"
        />
      </div>

      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <div
        tabIndex={0}
        role="region"
        aria-label="Audit log table"
        className="overflow-x-auto rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--cd-border)] text-[var(--cd-text-muted)]">
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">IP</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                <td className="px-4 py-2.5 font-mono">
                  {String(r.created_at).slice(0, 19).replace('T', ' ')}
                </td>
                <td className="px-4 py-2.5 font-mono font-medium">{r.action}</td>
                <td className="px-4 py-2.5">
                  {r.actor_type} {r.actor_id ? `(${r.actor_id.slice(0, 8)})` : ''}
                </td>
                <td className="px-4 py-2.5">
                  {r.target_type} {r.target_id ? `(${r.target_id.slice(0, 8)})` : ''}
                </td>
                <td className="px-4 py-2.5 font-mono">{r.ip ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </MasterShell>
  );
}
