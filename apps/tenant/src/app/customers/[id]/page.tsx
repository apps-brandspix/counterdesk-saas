'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../../components/ui/app-shell';
import {
  Button,
  ErrorBanner,
  ForbiddenState,
  LoadingRows,
  ModalDialog,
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
        <ForbiddenState />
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
          className="text-sm font-medium text-[var(--cd-text-muted)]"
        >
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
        <div className="grid gap-4 lg:grid-cols-3">
          <SurfaceCard>
            <h2 className="mb-3 text-sm font-semibold text-[var(--cd-text)]">Details</h2>
            <form onSubmit={handleSave} className="flex flex-col gap-3">
              <div>
                <label className="mb-1 block text-xs text-[var(--cd-text-muted)]">Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!canTenant(me.role, 'customers.edit')}
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--cd-text-muted)]">Phone</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={!canTenant(me.role, 'customers.edit')}
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--cd-text-muted)]">Notes</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={!canTenant(me.role, 'customers.edit')}
                  className="w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] p-2.5 text-sm"
                />
              </div>
              {canTenant(me.role, 'customers.edit') ? (
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save changes'}
                </Button>
              ) : null}
              {canTenant(me.role, 'customers.delete') ? (
                <Button type="button" variant="danger" onClick={() => setConfirmDelete(true)}>
                  Delete customer
                </Button>
              ) : null}
            </form>
          </SurfaceCard>

          <SurfaceCard>
            <h2 className="mb-3 text-sm font-semibold text-[var(--cd-text)]">
              Appointments ({customer.appointments.length})
            </h2>
            {customer.appointments.length === 0 ? (
              <p className="text-sm text-[var(--cd-text-muted)]">No appointments yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--cd-border)]">
                {customer.appointments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between py-2 text-sm">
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
            <h2 className="mb-3 text-sm font-semibold text-[var(--cd-text)]">
              {me.preset?.card_label ?? 'Service cards'} ({customer.service_cards.length})
            </h2>
            {customer.service_cards.length === 0 ? (
              <p className="text-sm text-[var(--cd-text-muted)]">No cards yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--cd-border)]">
                {customer.service_cards.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/cards/${c.id}`} className="hover:underline">
                      <p className="font-mono text-xs text-[var(--cd-text-muted)]">{c.number}</p>
                      <p className="font-medium text-[var(--cd-text)]">{c.item}</p>
                    </Link>
                    <span className="font-mono text-xs">
                      {formatMoney(Math.max(0, c.amount_minor - c.advance_minor), currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>
        </div>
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
