'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MessageSquare, Plus } from 'lucide-react';
import { buildWaMeLink } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Button,
  EmptyState,
  ErrorBanner,
  ForbiddenState,
  LoadingRows,
  ModalDialog,
  PillSearchBar,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { formatCustomerMeta, formatMoney, getInitials } from '../../lib/format';
import { getWorkspaceLinks } from '../../lib/role-routing';

interface CustomerItem {
  id: string;
  name: string;
  phone_e164: string;
  notes: string | null;
  visit_count: number;
  card_count: number;
  last_visit_at: string | null;
  balance_due_minor: number;
}

export default function CustomersPage() {
  const { me, authedFetch } = useAuth();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [items, setItems] = useState<CustomerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [optIn, setOptIn] = useState(true);
  const [saving, setSaving] = useState(false);
  const createKeyRef = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const loadCustomers = useCallback(async () => {
    if (!me || !canTenant(me.role, 'customers.view')) {
      setLoading(false);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const qs = debouncedQuery ? `?q=${encodeURIComponent(debouncedQuery)}` : '';
      const res = await authedFetch<{ items: CustomerItem[] }>(`/api/v1/customers${qs}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      setItems(res.items);
      setHasLoaded(true);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load customers');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [me, debouncedQuery, authedFetch]);

  useEffect(() => {
    void loadCustomers();
    return () => abortRef.current?.abort();
  }, [loadCustomers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await authedFetch('/api/v1/customers', {
        method: 'POST',
        idempotencyKey: createKeyRef.current,
        body: { name, phone, notes: notes || undefined, whatsapp_opt_in: optIn },
      });
      createKeyRef.current = crypto.randomUUID();
      setCreateOpen(false);
      setName('');
      setPhone('');
      setNotes('');
      await loadCustomers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create customer');
    } finally {
      setSaving(false);
    }
  };

  if (!me) {
    return null;
  }

  const allowed = canTenant(me.role, 'customers.view');
  const currency = me.active_tenant?.currency ?? 'INR';
  const countryCode = me.active_tenant?.country_code ?? '91';
  const tz = me.active_tenant?.timezone ?? 'UTC';

  return (
    <AppShell
      title="Customers"
      primaryAction={
        canTenant(me.role, 'customers.create') ? (
          <Button
            variant="primary"
            withArrow
            onClick={() => {
              createKeyRef.current = crypto.randomUUID();
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            New customer
          </Button>
        ) : null
      }
    >
      {!allowed ? (
        <ForbiddenState />
      ) : (
        <div className="flex flex-col gap-5">
          <PillSearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search name or phone"
            ariaLabel="Search customers"
          />

          {error ? <ErrorBanner message={error} onRetry={() => void loadCustomers()} /> : null}

          {loading && !hasLoaded ? (
            <LoadingRows count={4} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No customers found"
              description="Add your first customer to start booking appointments and creating service cards."
              action={
                canTenant(me.role, 'customers.create') ? (
                  <Button variant="primary" withArrow onClick={() => setCreateOpen(true)}>
                    + New customer
                  </Button>
                ) : null
              }
            />
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((cust) => (
                <li key={cust.id}>
                  <SurfaceCard className="flex h-full items-center justify-between gap-3 p-4 transition-colors hover:border-[var(--cd-border-strong)]">
                    <Link
                      href={`${getWorkspaceLinks(me.role).customers}/${cust.id}`}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--cd-accent-subtle)] text-xs font-semibold text-[var(--cd-accent-text)]">
                        {getInitials(cust.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-[var(--cd-text)]">
                            {cust.name}
                          </p>
                          {cust.balance_due_minor > 0 ? (
                            <StatusPill tone="amber">
                              {formatMoney(cust.balance_due_minor, currency)} due
                            </StatusPill>
                          ) : null}
                        </div>
                        <p className="mt-0.5 truncate font-mono text-xs text-[var(--cd-text-muted)]">
                          {cust.phone_e164}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[var(--cd-text-muted)]">
                          {formatCustomerMeta({
                            visitCount: cust.visit_count,
                            cardCount: cust.card_count,
                            lastVisitAt: cust.last_visit_at,
                            timeZone: tz,
                          })}
                        </p>
                      </div>
                    </Link>

                    <a
                      href={buildWaMeLink(cust.phone_e164, `Hello ${cust.name},`, countryCode)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Message ${cust.name} on WhatsApp`}
                      className="inline-flex h-12 w-12 min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-accent-text)] transition-colors hover:border-[var(--cd-accent)] hover:bg-[var(--cd-accent)] hover:text-white"
                    >
                      <MessageSquare className="h-4 w-4" />
                    </a>
                  </SurfaceCard>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ModalDialog open={createOpen} title="New customer" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="flex flex-col gap-3.5">
          <div>
            <label
              htmlFor="cust-name"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Full name
            </label>
            <input
              id="cust-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="cust-phone"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              WhatsApp number
            </label>
            <input
              id="cust-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="cust-notes"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Notes (optional)
            </label>
            <textarea
              id="cust-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] p-2.5 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--cd-text)]">
            <input
              type="checkbox"
              checked={optIn}
              onChange={(e) => setOptIn(e.target.checked)}
              className="h-4 w-4"
            />
            Customer agreed to receive WhatsApp messages
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save customer'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </AppShell>
  );
}
