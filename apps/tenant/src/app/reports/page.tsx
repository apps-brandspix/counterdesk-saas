'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Button,
  EmptyState,
  ErrorBanner,
  ForbiddenState,
  LoadingRows,
  SurfaceCard,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';

const REPORT_TYPES = [
  { key: 'pending_dues', label: 'Pending dues' },
  { key: 'revenue', label: 'Revenue collected' },
  { key: 'cards_summary', label: 'Service cards summary' },
  { key: 'appointments_by_day', label: 'Appointments by day' },
  { key: 'appointments_by_practitioner', label: 'Appointments by practitioner' },
  { key: 'no_show_rate', label: 'No-show rate' },
] as const;

export default function ReportsPage() {
  const { me, authedFetch } = useAuth();
  const [reportName, setReportName] = useState<string>('pending_dues');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!me || !canTenant(me.role, 'reports.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/reports/${reportName}`,
      );
      setRows(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [me, reportName, authedFetch]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    try {
      const csv = await authedFetch<string>(`/api/v1/reports/${reportName}?format=csv`);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${reportName}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'CSV export failed');
    }
  };

  if (!me) {
    return null;
  }

  const allowed = canTenant(me.role, 'reports.view');
  const headers = rows[0] ? Object.keys(rows[0]) : [];

  return (
    <AppShell
      title="Reports"
      primaryAction={
        canTenant(me.role, 'reports.export_csv') ? (
          <Button variant="primary" onClick={() => void handleExportCsv()}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        ) : null
      }
    >
      {!allowed ? (
        <ForbiddenState />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5">
            {REPORT_TYPES.map((rt) => (
              <button
                key={rt.key}
                type="button"
                onClick={() => setReportName(rt.key)}
                className={`min-h-[38px] rounded-md border px-3 text-xs font-medium ${
                  reportName === rt.key
                    ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-subtle)] text-[var(--cd-accent)]'
                    : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
                }`}
              >
                {rt.label}
              </button>
            ))}
          </div>

          {error ? <ErrorBanner message={error} onRetry={() => void loadReport()} /> : null}

          {loading ? (
            <LoadingRows count={3} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No data for this period"
              description="Adjust your report selection or record new activity."
            />
          ) : (
            <SurfaceCard className="overflow-x-auto p-0">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--cd-border)]">
                    {headers.map((h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-xs font-medium uppercase text-[var(--cd-text-muted)]"
                      >
                        {h.replace(/_/g, ' ')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, idx) => (
                    <tr
                      key={idx}
                      className="border-b border-[var(--cd-border)] last:border-b-0"
                    >
                      {headers.map((h) => (
                        <td key={h} className="px-4 py-3 font-mono text-xs text-[var(--cd-text)]">
                          {row[h] === null || row[h] === undefined ? '—' : String(row[h])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </SurfaceCard>
          )}
        </div>
      )}
    </AppShell>
  );
}
