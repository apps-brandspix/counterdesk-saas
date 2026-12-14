'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AppShell } from '../../components/ui/app-shell';
import {
  EmptyState,
  ErrorBanner,
  FilterChipRail,
  ForbiddenState,
  Input,
  ListCard,
  LoadingRows,
  PillButton,
  SurfaceCard,
  TiltedLabelTag,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import {
  addDaysToDayKey,
  formatCount,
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
    return '—';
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

  const activeReportLabel = REPORT_TYPES.find((r) => r.key === reportName)?.label ?? 'Report';

  return (
    <AppShell
      title="Reports"
      primaryAction={
        canTenant(me.role, 'reports.export_csv') ? (
          <PillButton variant="orange" withArrow onClick={() => void handleExportCsv()}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </PillButton>
        ) : null
      }
    >
      {!allowed ? (
        <ForbiddenState />
      ) : (
        <div className="flex flex-col gap-5">
          <SurfaceCard tone="sage" className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div>
              <TiltedLabelTag tone="dark">Analytics &amp; Exports</TiltedLabelTag>
              <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[#06301D] dark:text-white sm:text-3xl">
                {activeReportLabel}{' '}
                <span className="font-[family-name:var(--cd-font-serif)] font-normal italic">
                  insights
                </span>
              </h2>
              <p className="mt-1 text-xs text-[#0B4D2E] dark:text-[#B7E8C0]">
                {formatCount(rows.length, 'row', 'rows')} between {fromDate} and {toDate}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div>
                <label
                  htmlFor="report-from"
                  className="mb-1 block font-semibold text-[#06301D] dark:text-[#B7E8C0]"
                >
                  From
                </label>
                <Input
                  id="report-from"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-40"
                />
              </div>
              <div>
                <label
                  htmlFor="report-to"
                  className="mb-1 block font-semibold text-[#06301D] dark:text-[#B7E8C0]"
                >
                  To
                </label>
                <Input
                  id="report-to"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-40"
                />
              </div>
            </div>
          </SurfaceCard>

          <FilterChipRail
            ariaLabel="Report type"
            value={reportName}
            onChange={setReportName}
            options={REPORT_TYPES.map((rt) => ({ key: rt.key, label: rt.label }))}
          />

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
                  <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                    {activeReportLabel}
                  </h2>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={rows.slice(0, 14)}>
                        <XAxis dataKey={chartLabelKey} tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey={chartMetricKey} fill="#FF6A2B" radius={[12, 12, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </SurfaceCard>
              ) : null}

              <div
                tabIndex={0}
                role="region"
                aria-label="Report data cards"
                className="grid grid-cols-1 gap-3.5 md:grid-cols-2"
              >
                {rows.map((row, idx) => {
                  const primaryKey = headers[0] ?? 'item';
                  const metricKey =
                    headers.find((h) => h !== primaryKey && typeof row[h] === 'number') ??
                    headers[1];
                  const secondaryKeys = headers.filter((h) => h !== primaryKey && h !== metricKey);
                  return (
                    <ListCard
                      key={idx}
                      title={formatReportCell(primaryKey, row[primaryKey], currency, tz)}
                      subtitle={primaryKey.replace(/_minor$/, '').replace(/_/g, ' ')}
                      metric={
                        metricKey ? formatReportCell(metricKey, row[metricKey], currency, tz) : undefined
                      }
                      metricSublabel={
                        metricKey ? metricKey.replace(/_minor$/, '').replace(/_/g, ' ') : undefined
                      }
                      footer={
                        secondaryKeys.length > 0 ? (
                          <div className="flex flex-wrap gap-3">
                            {secondaryKeys.map((k) => (
                              <span key={k} className="font-mono text-xs">
                                <span className="text-[var(--cd-text-muted)]">
                                  {k.replace(/_minor$/, '').replace(/_/g, ' ')}:
                                </span>{' '}
                                <strong className="text-[var(--cd-text)]">
                                  {formatReportCell(k, row[k], currency, tz)}
                                </strong>
                              </span>
                            ))}
                          </div>
                        ) : undefined
                      }
                    />
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}
