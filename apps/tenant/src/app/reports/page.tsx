'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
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
import {
  addDaysToDayKey,
  formatDateInZone,
  formatMoney,
  formatNumber,
  todayInZone,
} from '../../lib/format';

const REPORT_TYPES = [
  { key: 'pending_dues', label: 'Pending dues' },
  { key: 'revenue', label: 'Revenue collected' },
  { key: 'cards_summary', label: 'Service cards summary' },
  { key: 'appointments_by_day', label: 'Appointments by day' },
  { key: 'appointments_by_practitioner', label: 'Appointments by practitioner' },
  { key: 'no_show_rate', label: 'No-show rate' },
] as const;

type ColumnFormat = 'money' | 'date' | 'percent' | 'count' | 'text';

const COLUMN_FORMATS: Record<string, ColumnFormat> = {
  balance_minor: 'money',
  amount_minor: 'money',
  total_minor: 'money',
  revenue_minor: 'money',
  collected_minor: 'money',
  outstanding_minor: 'money',
  due_on: 'date',
  day: 'date',
  date: 'date',
  no_show_rate: 'percent',
  rate: 'percent',
  appointments: 'count',
  count: 'count',
  opened: 'count',
  closed: 'count',
  no_shows: 'count',
};

function formatReportCell(
  key: string,
  val: unknown,
  currency: string,
  tz: string,
): string {
  if (val === null || val === undefined) {
    return 'â€”';
  }
  const fmt =
    COLUMN_FORMATS[key] ??
    (key.endsWith('_minor')
      ? 'money'
      : key.endsWith('_at') || key.endsWith('_on')
        ? 'date'
        : key.endsWith('_rate')
          ? 'percent'
          : typeof val === 'number'
            ? 'count'
            : 'text');

  if (fmt === 'money' && typeof val === 'number') {
    return formatMoney(val, currency);
  }
  if (fmt === 'date') {
    return formatDateInZone(String(val), tz) || String(val);
  }
  if (fmt === 'percent' && typeof val === 'number') {
    return `${val.toFixed(1)}%`;
  }
  if (fmt === 'count' && typeof val === 'number') {
    return formatNumber(val);
  }
  return String(val);
}

export default function ReportsPage() {
  const { me, authedFetch } = useAuth();
  const tz = me?.active_tenant?.timezone ?? 'UTC';
  const [reportName, setReportName] = useState<string>('pending_dues');
  const [toDate, setToDate] = useState<string>(() => todayInZone(tz));
  const [fromDate, setFromDate] = useState<string>(() => addDaysToDayKey(todayInZone(tz), -29));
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
      const qs = `from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`;
      const res = await authedFetch<{ items: Array<Record<string, unknown>> }>(
        `/api/v1/reports/${reportName}?${qs}`,
      );
      setRows(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [me, reportName, fromDate, toDate, authedFetch]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    try {
      const qs = `format=csv&from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`;
      const csv = await authedFetch<string>(`/api/v1/reports/${reportName}?${qs}`);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${reportName}-${fromDate}-to-${toDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'CSV export failed');
    }
  };

  const headers = useMemo(() => (rows[0] ? Object.keys(rows[0]) : []), [rows]);
  const chartMetricKey = useMemo(
    () => headers.find((h) => typeof rows[0]?.[h] === 'number') ?? null,
    [headers, rows],
  );
  const chartLabelKey = useMemo(
    () => headers.find((h) => h !== chartMetricKey) ?? headers[0] ?? 'label',
    [headers, chartMetricKey],
  );

  if (!me) {
    return null;
  }

  const allowed = canTenant(me.role, 'reports.view');
  const currency = me.active_tenant?.currency ?? 'INR';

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
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {REPORT_TYPES.map((rt) => (
                <button
                  key={rt.key}
                  type="button"
                  onClick={() => setReportName(rt.key)}
                  className={`min-h-[48px] rounded-full border px-4 text-xs font-medium ${
                    reportName === rt.key
                      ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]'
                      : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
                  }`}
                >
                  {rt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div>
                <label htmlFor="report-from" className="mb-1 block text-[var(--cd-text-muted)]">
                  From
                </label>
                <input
                  id="report-from"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="min-h-[48px] rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
                />
              </div>
              <div>
                <label htmlFor="report-to" className="mb-1 block text-[var(--cd-text-muted)]">
                  To
                </label>
                <input
                  id="report-to"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="min-h-[48px] rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3"
                />
              </div>
            </div>
          </div>

          {error ? <ErrorBanner message={error} onRetry={() => void loadReport()} /> : null}

          {loading ? (
            <LoadingRows count={3} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No data for this period"
              description="Adjust your report selection or date range."
            />
          ) : (
            <>
              {chartMetricKey ? (
                <SurfaceCard>
                  <h2 className="mb-3 text-sm font-semibold text-[var(--cd-text)]">
                    {REPORT_TYPES.find((r) => r.key === reportName)?.label}
                  </h2>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={rows.slice(0, 14)}>
                        <XAxis dataKey={chartLabelKey} tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey={chartMetricKey} fill="var(--cd-accent)" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </SurfaceCard>
              ) : null}

              <SurfaceCard className="p-0">
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Report data table"
                  className="overflow-x-auto rounded-[var(--cd-radius-lg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
                >
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--cd-border)]">
                      {headers.map((h) => (
                        <th
                          key={h}
                          className="px-4 py-3 text-xs font-medium uppercase text-[var(--cd-text-muted)]"
                        >
                          {h.replace(/_minor$/, '').replace(/_/g, ' ')}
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
                            {formatReportCell(h, row[h], currency, tz)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </SurfaceCard>
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}
