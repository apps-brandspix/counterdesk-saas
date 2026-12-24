'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MessageSquare, Plus } from 'lucide-react';
import { buildWaMeLink } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  AvatarStack,
  Button,
  EmptyState,
  ErrorBanner,
  ForbiddenState,
  ListCard,
  LoadingRows,
  ModalDialog,
  PillButton,
  PillSearchBar,
  StatTile,
  SurfaceCard,
  TiltedLabelTag,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { formatCount, formatCustomerMeta, formatMoney } from '../../lib/format';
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

  const totalDueMinor = items.reduce((sum, c) => sum + c.balance_due_minor, 0);

  return (
    <AppShell
      title="Customers"
      primaryAction={
        canTenant(me.role, 'customers.create') ? (
          <PillButton
            variant="orange"
            withArrow
            onClick={() => {
              createKeyRef.current = crypto.randomUUID();
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            New customer
          </PillButton>
        ) : null
      }
    >
      {!allowed ? (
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
      ) : (
        <div className="flex flex-col gap-5">
          {/* Hero Moment: Ref 2 Forest Stage + AvatarStack + Total Dues StatTile */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_0.65fr]">
            <SurfaceCard tone="dark" className="flex flex-col justify-between gap-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <TiltedLabelTag tone="mint">Customer Directory</TiltedLabelTag>
                  <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-white sm:text-3xl">
                    Every visit, card &amp;{' '}
                    <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-soft)]">
                      WhatsApp
                    </span>{' '}
                    thread
                  </h2>
                </div>
              </div>
              <AvatarStack
                dark
                headline={String(items.length)}
                names={items.slice(0, 4).map((c) => c.name)}
                extraLabel={items.length > 4 ? `+${items.length - 4}` : undefined}
                caption="customers in view"
              />
            </SurfaceCard>
            {me && canTenant(me.role, 'reports.money_totals') ? (
              <StatTile
                label="Outstanding balance"
                value={formatMoney(totalDueMinor, currency)}
                sublabel={`${formatCount(items.filter((c) => c.balance_due_minor > 0).length, 'customer', 'customers')} with dues`}
                tone="peach"
              />
            ) : null}
          </section>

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
                  <PillButton variant="orange" withArrow onClick={() => setCreateOpen(true)}>
                    + New customer
                  </PillButton>
                ) : null
              }
            />
          ) : (
            <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {items.map((cust) => (
                <li key={cust.id}>
                  <ListCard
                    leading={<Avatar name={cust.name} tone="mint" />}
                    title={
                      <Link
                        href={`${getWorkspaceLinks(me.role).customers}/${cust.id}`}
                        className="hover:underline"
                      >
                        {cust.name}
                      </Link>
                    }
                    subtitle={<span className="font-mono">{cust.phone_e164}</span>}
                    metric={
                      cust.balance_due_minor > 0
                        ? formatMoney(cust.balance_due_minor, currency)
                        : `${cust.visit_count}`
                    }
                    metricSublabel={
                      cust.balance_due_minor > 0 ? 'Balance due' : `${cust.card_count} cards`
                    }
                    footer={
                      <span>
                        {formatCustomerMeta({
                          visitCount: cust.visit_count,
                          cardCount: cust.card_count,
                          lastVisitAt: cust.last_visit_at,
                          timeZone: tz,
                        })}
                      </span>
                    }
                    action={
                      <a
                        href={buildWaMeLink(cust.phone_e164, `Hello ${cust.name},`, countryCode)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Message ${cust.name} on WhatsApp`}
                        className="inline-flex h-11 min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--cd-cta)] px-3.5 text-xs font-bold text-white shadow-[var(--cd-shadow-orange)] transition-transform hover:-translate-y-0.5"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>WhatsApp</span>
                      </a>
                    }
                  />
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
