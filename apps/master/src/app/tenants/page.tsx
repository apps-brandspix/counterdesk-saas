'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toCsv } from '@counterdesk/contracts/domain';
import { canPlatform } from '@counterdesk/contracts/permissions';
import {
  createColumnHelper,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Avatar,
  AvatarStack,
  Button,
  Input,
  ListCard,
  ModalDialog,
  PillButton,
  PillSearchBar,
  Select,
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
  type PillTone,
} from '@counterdesk/ui';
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
  const [planOptions, setPlanOptions] = useState<Array<{ key: string; name: string }>>([]);
  const [typeOptions, setTypeOptions] = useState<Array<{ key: string; name: string }>>([]);
  const [rows, setRows] = useState<TenantRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Create shop modal
  const [createOpen, setCreateOpen] = useState(false);
  const [bizName, setBizName] = useState('');
  const [bizType, setBizType] = useState('repair');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [planKey, setPlanKey] = useState('growth');
  const [creating, setCreating] = useState(false);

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
    void authedFetch<{ items: Array<{ key: string; name: string }> }>('/admin/v1/plans')
      .then((res) => setPlanOptions(res.items))
      .catch(() => undefined);
    void authedFetch<{ items: Array<{ key: string; name: string }> }>('/admin/v1/business-types')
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
        if (businessType !== 'all') params.set('type', businessType);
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

  const canCreateTenant = me ? canPlatform(me.platform_user.role, 'tenants.edit') : false;

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await authedFetch('/admin/v1/tenants', {
        method: 'POST',
        body: {
          business_name: bizName.trim(),
          business_type_key: bizType,
          owner_name: ownerName.trim(),
          owner_email: ownerEmail.trim() || undefined,
          owner_phone: ownerPhone.trim() || undefined,
          owner_password: ownerPassword || undefined,
          plan_key: planKey,
        },
      });
      setCreateOpen(false);
      setBizName('');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPhone('');
      setOwnerPassword('');
      await loadTenants();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create shop');
    } finally {
      setCreating(false);
    }
  };

  return (
    <MasterShell
      title="Shops"
      primaryAction={
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={exportCsv}>
            Export CSV
          </Button>
          {canCreateTenant ? (
            <PillButton variant="burgundy" withArrow onClick={() => setCreateOpen(true)}>
              New Shop
            </PillButton>
          ) : null}
        </div>
      }
    >
      {/* Ref 3 Burgundy + Blush Directory Hero */}
      <SurfaceCard tone="dark" className="mb-5 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <TiltedLabelTag tone="blush">Merchant Fleet</TiltedLabelTag>
          <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-white sm:text-3xl">
            Every registered{' '}
            <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-soft)]">
              business
            </span>{' '}
            on ServiceCard
          </h2>
        </div>
        <AvatarStack
          dark
          headline={String(rows.length)}
          names={rows.slice(0, 4).map((r) => r.name)}
          caption="tenants matching filters"
        />
      </SurfaceCard>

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
            <option key={p.key} value={p.key}>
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
              {t.name}
            </option>
          ))}
        </Select>
      </div>

      {error ? (
        <div className="mb-4 rounded-[var(--cd-radius-md)] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {/* Rounded ListCards replacing plain HTML table across all viewports */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Tenants directory"
        className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
      >
        {table.getRowModel().rows.map((tRow) => {
          const row = tRow.original;
          return (
            <Link key={row.id} href={`${tenantsBasePath}/${row.id}`} className="block">
              <ListCard
                leading={<Avatar name={row.name} tone="blush" />}
                title={row.name}
                subtitle={
                  <span>
                    {row.business_type_label} · {row.owner_phone ?? row.owner_email ?? '—'}
                  </span>
                }
                metric={row.monthly_appointments}
                metricSublabel="appts / mo"
                footer={
                  <span>
                    {row.plan_name ?? 'Trial'} · {row.user_count} users ·{' '}
                    {String(row.created_at).slice(0, 10)}
                  </span>
                }
                action={
                  <StatusPill tone={TENANT_STATUS_TONE[row.status] ?? 'grey'}>
                    {row.status}
                  </StatusPill>
                }
              />
            </Link>
          );
        })}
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

      <ModalDialog open={createOpen} title="Create Shop Workspace" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreateTenant} className="flex flex-col gap-3">
          <Input
            required
            value={bizName}
            onChange={(e) => setBizName(e.target.value)}
            placeholder="Business name (e.g. Sri Mobile Care)"
          />
          <div className="grid grid-cols-2 gap-2">
            <Select value={bizType} onChange={(e) => setBizType(e.target.value)}>
              {typeOptions.length ? (
                typeOptions.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name}
                  </option>
                ))
              ) : (
                <>
                  <option value="repair">Repair Shop</option>
                  <option value="clinic">Clinic</option>
                  <option value="parlour">Parlour</option>
                  <option value="other">Other</option>
                </>
              )}
            </Select>
            <Select value={planKey} onChange={(e) => setPlanKey(e.target.value)}>
              {planOptions.length ? (
                planOptions.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))
              ) : (
                <>
                  <option value="starter">Starter</option>
                  <option value="growth">Growth</option>
                  <option value="pro">Pro</option>
                </>
              )}
            </Select>
          </div>
          <Input
            required
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            placeholder="Owner full name"
          />
          <Input
            type="email"
            value={ownerEmail}
            onChange={(e) => setOwnerEmail(e.target.value)}
            placeholder="Owner email (optional if phone set)"
          />
          <Input
            value={ownerPhone}
            onChange={(e) => setOwnerPhone(e.target.value)}
            placeholder="Owner phone (optional if email set)"
          />
          <Input
            type="password"
            minLength={8}
            value={ownerPassword}
            onChange={(e) => setOwnerPassword(e.target.value)}
            placeholder="Initial password (min 8 chars, optional)"
          />
          <PillButton type="submit" variant="burgundy" disabled={creating}>
            {creating ? 'Creating shop...' : 'Create shop'}
          </PillButton>
        </form>
      </ModalDialog>
    </MasterShell>
  );
}
