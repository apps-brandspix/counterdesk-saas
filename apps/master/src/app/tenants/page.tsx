'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toCsv } from '@counterdesk/contracts/domain';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Avatar, Button, PillSearchBar, Select, StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';
import { getMasterWorkspaceLinks } from '../../lib/master-routing';

interface TenantRow {
  id: string;
  name: string;
  status: string;
  business_type_label: string;
  plan_name: string | null;
  owner_name: string;
  owner_phone: string | null;
  owner_email: string | null;
  monthly_appointments: number;
  user_count: number;
  created_at: string;
}

const columnHelper = createColumnHelper<TenantRow>();

const TENANT_STATUS_TONE: Record<string, PillTone> = {
  active: 'green',
  trial: 'blue',
  past_due: 'amber',
  suspended: 'red',
  cancelled: 'grey',
};

export default function MasterTenantsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [status, setStatus] = useState('all');
  const [plan, setPlan] = useState('all');
  const [businessType, setBusinessType] = useState('all');
  const [planOptions, setPlanOptions] = useState<Array<{ code: string; name: string }>>([]);
  const [typeOptions, setTypeOptions] = useState<Array<{ key: string; label: string }>>([]);
  const [rows, setRows] = useState<TenantRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const tenantsBasePath = me
    ? getMasterWorkspaceLinks(me.platform_user.role).tenants
    : '/tenants';

  const columns = useMemo(
    () => [
      columnHelper.accessor('name', {
        header: 'Business',
        cell: (info) => (
          <Link href={`${tenantsBasePath}/${info.row.original.id}`} className="font-medium hover:underline">
            <div>{info.getValue()}</div>
            <div className="font-mono text-xs text-[var(--cd-text-muted)]">
              {info.row.original.owner_phone ?? info.row.original.owner_email}
            </div>
          </Link>
        ),
      }),
      columnHelper.accessor('business_type_label', { header: 'Type' }),
      columnHelper.accessor('plan_name', {
        header: 'Plan',
        cell: (info) => info.getValue() ?? '—',
      }),
      columnHelper.accessor('status', {
        header: 'Status',
        cell: (info) => {
          const val = info.getValue();
          return <StatusPill tone={TENANT_STATUS_TONE[val] ?? 'grey'}>{val}</StatusPill>;
        },
      }),
      columnHelper.accessor('monthly_appointments', { header: 'Appts / mo' }),
      columnHelper.accessor('user_count', { header: 'Users' }),
      columnHelper.accessor('created_at', {
        header: 'Created',
        cell: (info) => String(info.getValue()).slice(0, 10),
      }),
    ],
    [tenantsBasePath],
  );

  useEffect(() => {
    if (!me) {
      return;
    }
    void authedFetch<{ items: Array<{ code: string; name: string }> }>('/admin/v1/plans')
      .then((res) => setPlanOptions(res.items))
      .catch(() => undefined);
    void authedFetch<{ items: Array<{ key: string; label: string }> }>('/admin/v1/business-types')
      .then((res) => setTypeOptions(res.items))
      .catch(() => undefined);
  }, [me, authedFetch]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(q.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  const loadTenants = useCallback(
    async (cursor?: string) => {
      if (!me) {
        return;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debouncedQ) params.set('q', debouncedQ);
        if (status !== 'all') params.set('status', status);
        if (plan !== 'all') params.set('plan', plan);
        if (businessType !== 'all') params.set('business_type', businessType);
        if (cursor) params.set('cursor', cursor);

        const res = await authedFetch<{ items: TenantRow[]; next_cursor: string | null }>(
          `/admin/v1/tenants?${params.toString()}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) {
          return;
        }
        setRows(cursor ? (prev) => [...prev, ...res.items] : res.items);
        setNextCursor(res.next_cursor);
        setHasLoaded(true);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(err instanceof Error ? err.message : 'Failed to load tenants');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [me, debouncedQ, status, plan, businessType, authedFetch],
  );

  useEffect(() => {
    void loadTenants();
    return () => abortRef.current?.abort();
  }, [loadTenants]);

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const exportCsv = () => {
    const csv = toCsv(
      ['Name', 'Type', 'Plan', 'Status', 'MonthlyAppts', 'Users', 'Created'],
      rows.map((r) => [
        r.name,
        r.business_type_label,
        r.plan_name ?? '',
        r.status,
        r.monthly_appointments,
        r.user_count,
        String(r.created_at).slice(0, 10),
      ]),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tenants.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <MasterShell
      title="Tenants"
      primaryAction={
        <button
          type="button"
          onClick={exportCsv}
          className="min-h-[40px] rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-white"
        >
          Export CSV
        </button>
      }
    >
      <div className="mb-5 grid grid-cols-1 gap-3 lg:grid-cols-[1fr_auto_auto_auto]">
        <PillSearchBar
          value={q}
          onChange={setQ}
          placeholder="Search name, phone, email, or tenant ID"
          ariaLabel="Search tenants"
        />
        <Select
          aria-label="Status filter"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="lg:w-40"
        >
          <option value="all">Status: All</option>
          <option value="trial">Trial</option>
          <option value="active">Active</option>
          <option value="past_due">Past due</option>
          <option value="suspended">Suspended</option>
          <option value="cancelled">Cancelled</option>
        </Select>
        <Select
          aria-label="Plan filter"
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
          className="lg:w-40"
        >
          <option value="all">Plan: All</option>
          {planOptions.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Business type filter"
          value={businessType}
          onChange={(e) => setBusinessType(e.target.value)}
          className="lg:w-44"
        >
          <option value="all">Type: All</option>
          {typeOptions.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </Select>
      </div>

      {error ? (
        <div className="mb-4 rounded-[var(--cd-radius-md)] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <div
        tabIndex={0}
        role="region"
        aria-label="Tenants table"
        className="hidden overflow-x-auto rounded-[var(--cd-radius-lg)] border border-[var(--cd-border)] bg-[var(--cd-surface)] shadow-[var(--cd-shadow-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] md:block"
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-muted)]">
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wide text-[var(--cd-text-muted)]"
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className="border-b border-[var(--cd-border)] transition-colors last:border-b-0 hover:bg-[var(--cd-surface-muted)]"
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-4 py-3.5">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Stacked mobile / small-tablet Bento view < 768px */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:hidden">
        {rows.map((row) => (
          <Link key={row.id} href={`${tenantsBasePath}/${row.id}`} className="block">
            <SurfaceCard className="flex h-full flex-col justify-between gap-3 p-4 transition-colors hover:border-[var(--cd-border-strong)]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={row.name} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--cd-text)]">{row.name}</p>
                    <p className="truncate text-xs text-[var(--cd-text-muted)]">
                      {row.business_type_label}
                    </p>
                  </div>
                </div>
                <StatusPill tone={TENANT_STATUS_TONE[row.status] ?? 'grey'}>{row.status}</StatusPill>
              </div>
              <div className="flex items-center justify-between border-t border-[var(--cd-border)] pt-2.5 text-xs text-[var(--cd-text-muted)]">
                <span>{row.plan_name ?? 'Trial'}</span>
                <span className="font-mono">
                  {row.user_count} users · {row.monthly_appointments} appts/mo
                </span>
              </div>
            </SurfaceCard>
          </Link>
        ))}
      </div>

      {loading && !hasLoaded ? <p className="mt-3 text-xs text-[var(--cd-text-muted)]">Loading...</p> : null}

      {nextCursor ? (
        <div className="mt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={() => void loadTenants(nextCursor)}
          >
            Load more
          </Button>
        </div>
      ) : null}
    </MasterShell>
  );
}
