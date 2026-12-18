'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../../components/ui/app-shell';
import {
  Avatar,
  Button,
  ErrorBanner,
  ForbiddenState,
  Input,
  LoadingRows,
  ModalDialog,
  SplitSpecPanel,
  StatusPill,
  SurfaceCard,
} from '../../../components/ui/primitives';
import { useAuth } from '../../../lib/auth-context';
import { formatCount, formatDateInZone, formatMoney } from '../../../lib/format';
import { getWorkspaceLinks } from '../../../lib/role-routing';

interface CustomerDetail {
  id: string;
  name: string;
  phone_e164: string;
  notes: string | null;
  version: number;
  appointments: Array<{
    id: string;
    service: string;
    starts_at: string;
    status: string;
    price_minor: number;
  }>;
  service_cards: Array<{
    id: string;
    number: string;
    item: string;
    status: string;
    amount_minor: number;
    advance_minor: number;
  }>;
}

export default function CustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { me, authedFetch } = useAuth();
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    if (!me || !params.id || !canTenant(me.role, 'customers.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch<CustomerDetail>(`/api/v1/customers/${params.id}`);
      setCustomer(res);
      setName(res.name);
      setPhone(res.phone_e164);
      setNotes(res.notes ?? '');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Customer not found');
    } finally {
      setLoading(false);
    }
  }, [me, params.id, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await authedFetch(`/api/v1/customers/${customer.id}`, {
        method: 'PATCH',
        ifMatch: customer.version,
        body: { name, phone, notes: notes || null },
      });
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update customer');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!customer) {
      return;
    }
    try {
      await authedFetch(`/api/v1/customers/${customer.id}`, { method: 'DELETE' });
      router.replace(me ? getWorkspaceLinks(me.role).customers : '/customers');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete customer');
      setConfirmDelete(false);
    }
  };

  if (!me) {
    return null;
  }

  if (!canTenant(me.role, 'customers.view')) {
    return (
      <AppShell title="Customer">
        <ForbiddenState
          action={
            <Link
              href={getWorkspaceLinks(me.role).today}
              className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[var(--cd-accent)] px-5 text-sm font-semibold text-white"
            >
              Go to Today
            </Link>
          }
        />
      </AppShell>
    );
  }

  const currency = me.active_tenant?.currency ?? 'INR';
  const tz = me.active_tenant?.timezone ?? 'UTC';

  return (
    <AppShell
      title={customer?.name ?? 'Customer detail'}
      primaryAction={
        <Link
          href={getWorkspaceLinks(me.role).customers}
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] hover:bg-[var(--cd-surface-muted)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to list
        </Link>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void load()} />
        </div>
      ) : null}

      {loading || !customer ? (
        <LoadingRows count={3} />
      ) : (
        <SplitSpecPanel
          spec={
            <SurfaceCard tone="dark" className="flex flex-col gap-5 p-6">
              <div className="flex items-center gap-3">
                <Avatar name={customer.name} />
                <div className="min-w-0">
                  <h2 className="truncate font-[family-name:var(--cd-font-display)] text-lg font-bold text-white">
                    {customer.name}
                  </h2>
                  <p className="truncate font-mono text-xs text-[#6ee7b7]">{customer.phone_e164}</p>
                </div>
              </div>

              <form onSubmit={handleSave} className="flex flex-col gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-white/75">Name</label>
                  <Input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={!canTenant(me.role, 'customers.edit')}
                    className="border-white/15 bg-white/10 text-white placeholder:text-white/50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-white/75">Phone</label>
                  <Input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    disabled={!canTenant(me.role, 'customers.edit')}
                    className="border-white/15 bg-white/10 font-mono text-white placeholder:text-white/50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-white/75">Notes</label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    disabled={!canTenant(me.role, 'customers.edit')}
                    className="w-full rounded-[var(--cd-radius-md)] border border-white/15 bg-white/10 p-3 text-sm text-white placeholder:text-white/50 focus:border-[#6ee7b7] focus:outline-none"
                  />
                </div>
                {canTenant(me.role, 'customers.edit') ? (
                  <Button type="submit" variant="primary" withArrow disabled={saving}>
                    {saving ? 'Saving...' : 'Save changes'}
                  </Button>
                ) : null}
                {canTenant(me.role, 'customers.delete') ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-red-400/35 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/15"
                  >
                    Delete customer
                  </button>
                ) : null}
              </form>
            </SurfaceCard>
          }
        >
          <div className="grid gap-4 md:grid-cols-2">
            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                Appointments ({customer.appointments.length})
              </h2>
              {customer.appointments.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No appointments yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {customer.appointments.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center justify-between rounded-[18px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-[var(--cd-text)]">{a.service}</p>
                        <p className="text-xs text-[var(--cd-text-muted)]">
                          {formatDateInZone(a.starts_at, tz)}
                        </p>
                      </div>
                      <StatusPill tone="grey">{a.status}</StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                {me.preset?.card_label ?? 'Service cards'} ({customer.service_cards.length})
              </h2>
              {customer.service_cards.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No cards yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {customer.service_cards.map((c) => (
                    <li
                      key={c.id}
                      className="flex items-center justify-between rounded-[18px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5 text-sm"
                    >
                      <Link
                        href={`${getWorkspaceLinks(me.role).cards}/${c.id}`}
                        className="min-w-0 hover:underline"
                      >
                        <p className="font-mono text-xs text-[var(--cd-accent-text)]">{c.number}</p>
                        <p className="truncate font-medium text-[var(--cd-text)]">{c.item}</p>
                      </Link>
                      <span className="font-mono text-xs font-semibold text-[var(--cd-text)]">
                        {formatMoney(Math.max(0, c.amount_minor - c.advance_minor), currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </div>
        </SplitSpecPanel>
      )}

      <ModalDialog
        open={confirmDelete}
        title="Delete customer?"
        onClose={() => setConfirmDelete(false)}
      >
        <p className="text-sm text-[var(--cd-text-muted)]">
          This will delete {customer?.name} along with{' '}
          {formatCount(customer?.appointments.length ?? 0, 'appointment', 'appointments')} and{' '}
          {formatCount(customer?.service_cards.length ?? 0, 'card', 'cards')}.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void handleDelete()}>
            Confirm delete
          </Button>
        </div>
      </ModalDialog>
    </AppShell>
  );
}
