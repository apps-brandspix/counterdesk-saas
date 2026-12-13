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
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';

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

export default function MasterTenantsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [status, setStatus] = useState('all');
  const [plan, setPlan] = useState('all');
  const [rows, setRows] = useState<TenantRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const columns = useMemo(
    () => [
      columnHelper.accessor('name', {
        header: 'Business',
        cell: (info) => (
          <Link href={`/tenants/${info.row.original.id}`} className="font-medium hover:underline">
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
        cell: (info) => (
          <span className="rounded-full bg-[var(--cd-status-grey-bg)] px-2.5 py-0.5 text-xs font-medium capitalize text-[var(--cd-status-grey-fg)]">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('monthly_appointments', { header: 'Appts / mo' }),
      columnHelper.accessor('user_count', { header: 'Users' }),
      columnHelper.accessor('created_at', {
        header: 'Created',
        cell: (info) => String(info.getValue()).slice(0, 10),
      }),
    ],
    [],
  );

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
    [me, debouncedQ, status, plan, authedFetch],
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
      <div className="mb-4 flex flex-wrap gap-2">
        <input
          type="search"
          aria-label="Search tenants"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, phone, email, or tenant ID"
          className="min-h-[40px] flex-1 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
        />
        <select
          aria-label="Status filter"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
        >
          <option value="all">Status: All</option>
          <option value="trial">Trial</option>
          <option value="active">Active</option>
          <option value="past_due">Past due</option>
          <option value="suspended">Suspended</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          aria-label="Plan filter"
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
          className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
        >
          <option value="all">Plan: All</option>
          <option value="starter">Starter</option>
          <option value="growth">Growth</option>
          <option value="pro">Pro</option>
        </select>
      </div>

      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      <div className="hidden overflow-x-auto rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-[var(--cd-border)]">
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    className="px-4 py-3 text-xs font-medium uppercase text-[var(--cd-text-muted)]"
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-4 py-3">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Stacked mobile view < 768px */}
      <div className="flex flex-col gap-2 md:hidden">
        {rows.map((row) => (
          <Link
            key={row.id}
            href={`/tenants/${row.id}`}
            className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4"
          >
            <div className="flex items-center justify-between">
              <p className="font-medium">{row.name}</p>
              <span className="text-xs capitalize text-[var(--cd-text-muted)]">{row.status}</span>
            </div>
            <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
              {row.business_type_label} · {row.plan_name ?? 'Trial'} · {row.user_count} users
            </p>
          </Link>
        ))}
      </div>

      {loading && !hasLoaded ? <p className="mt-3 text-xs text-[var(--cd-text-muted)]">Loading...</p> : null}

      {nextCursor ? (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => void loadTenants(nextCursor)}
            className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-sm"
          >
            Load more
          </button>
        </div>
      ) : null}
    </MasterShell>
  );
}
