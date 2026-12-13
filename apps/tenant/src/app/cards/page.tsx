'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus, Search } from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Button,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  ModalDialog,
  StatusPill,
  SurfaceCard,
  type PillTone,
} from '../../components/ui/primitives';
import { ApiClientError } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { formatMoney, parseMoneyToMinor } from '../../lib/format';

interface ServiceCardItem {
  id: string;
  number: string;
  customer_name: string;
  item: string;
  issue: string | null;
  amount_minor: number;
  advance_minor: number;
  balance_minor: number;
  status: CardStatusKey;
  overdue: boolean;
  due_on: string | null;
  visits_total: number | null;
  visits_used: number;
  warranty_days: number | null;
}

interface CustomerOption {
  id: string;
  name: string;
  phone_e164: string;
}

const CARD_TONE: Record<CardStatusKey, PillTone> = {
  new: 'blue',
  working: 'amber',
  waiting: 'grey',
  ready: 'green',
  closed: 'grey',
};

function CardsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { me, authedFetch } = useAuth();
  const handledNewRef = useRef(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CardStatusKey | 'all'>('all');
  const [items, setItems] = useState<ServiceCardItem[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [itemText, setItemText] = useState('');
  const [issueText, setIssueText] = useState('');
  const [amountRupees, setAmountRupees] = useState('0');
  const [advanceRupees, setAdvanceRupees] = useState('0');
  const [dueOn, setDueOn] = useState('');
  const [visitsTotal, setVisitsTotal] = useState('');
  const [warrantyDays, setWarrantyDays] = useState('');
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
      return;
    }
    try {
      const custRes = await authedFetch<{ items: CustomerOption[] }>('/api/v1/customers?limit=100');
      setCustomers(custRes.items);
    } catch {
      // handled when creating a card
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const loadCards = useCallback(async () => {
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
      if (statusFilter !== 'all') {
        params.set('status', statusFilter);
      }
      if (debouncedQuery) {
        params.set('q', debouncedQuery);
      }
      const res = await authedFetch<{ items: ServiceCardItem[] }>(
        `/api/v1/cards?${params.toString()}`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) {
        return;
      }
      setItems(res.items);
      setHasLoaded(true);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load service cards');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [me, statusFilter, debouncedQuery, authedFetch]);

  useEffect(() => {
    void loadCards();
    return () => abortRef.current?.abort();
  }, [loadCards]);

  const openCreateModal = useCallback(() => {
    createKeyRef.current = crypto.randomUUID();
    setCustomerId((prev) => prev || customers[0]?.id || '');
    setItemText('');
    setIssueText('');
    setAmountRupees('0');
    setAdvanceRupees('0');
    setDueOn('');
    setVisitsTotal('');
    setWarrantyDays('');
    setCreateOpen(true);
  }, [customers]);

  useEffect(() => {
    if (!me || loading || handledNewRef.current) {
      return;
    }
    if (searchParams.get('new') === '1') {
      handledNewRef.current = true;
      openCreateModal();
      router.replace('/cards');
    }
  }, [me, loading, searchParams, openCreateModal, router]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const amountMinor = amountRupees.trim() === '' ? 0 : parseMoneyToMinor(amountRupees, currency);
      const advanceMinor =
        advanceRupees.trim() === '' ? 0 : parseMoneyToMinor(advanceRupees, currency);
      if (amountMinor === null || advanceMinor === null) {
        setError('Enter valid non-negative amounts with up to 2 decimal places.');
        setSaving(false);
        return;
      }
      await authedFetch('/api/v1/cards', {
        method: 'POST',
        idempotencyKey: createKeyRef.current,
        body: {
          customer_id: customerId,
          item: itemText,
          issue: issueText || undefined,
          amount_minor: amountMinor,
          advance_minor: advanceMinor,
          due_on: dueOn || null,
          visits_total: visitsTotal ? Number(visitsTotal) : null,
          warranty_days: warrantyDays ? Number(warrantyDays) : null,
        },
      });
      createKeyRef.current = crypto.randomUUID();
      setCreateOpen(false);
      setItemText('');
      setIssueText('');
      await loadCards();
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.code === 'plan_limit_reached') {
        setError(`${err.message} Go to Billing to upgrade.`);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to create card');
      }
    } finally {
      setSaving(false);
    }
  };

  if (!me) {
    return null;
  }

  const preset = me.preset;
  const cardLabel = preset?.card_label ?? 'Service card';
  const statuses = preset?.card_statuses ?? [
    { key: 'new' as const, label: 'New' },
    { key: 'working' as const, label: 'Working' },
    { key: 'waiting' as const, label: 'Waiting' },
    { key: 'ready' as const, label: 'Ready' },
    { key: 'closed' as const, label: 'Closed' },
  ];
  const currency = me.active_tenant?.currency ?? 'INR';
  const hideClinicNotes = me.active_tenant?.settings?.hide_clinic_notes === true;

  const getStatusLabel = (key: CardStatusKey) =>
    statuses.find((s) => s.key === key)?.label ?? key;

  return (
    <AppShell
      title={`${cardLabel}s`}
      primaryAction={
        canTenant(me.role, 'cards.create') ? (
          <Button variant="primary" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            New card
          </Button>
        ) : null
      }
    >
      <div className="flex flex-col gap-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cd-text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={preset?.search_hint ?? 'Search card no., name or item'}
            aria-label={`Search ${cardLabel}`}
            className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] pl-9 pr-3 text-sm text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`min-h-[36px] rounded-full border px-3 text-xs font-medium ${
              statusFilter === 'all'
                ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-subtle)] text-[var(--cd-accent)]'
                : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
            }`}
          >
            All
          </button>
          {statuses.map((st) => (
            <button
              key={st.key}
              type="button"
              onClick={() => setStatusFilter(st.key)}
              className={`min-h-[36px] rounded-full border px-3 text-xs font-medium ${
                statusFilter === st.key
                  ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-subtle)] text-[var(--cd-accent)]'
                  : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {error ? <ErrorBanner message={error} onRetry={() => void loadCards()} /> : null}

        {loading && !hasLoaded ? (
          <LoadingRows count={4} />
        ) : items.length === 0 ? (
          <EmptyState
            title={`No ${cardLabel.toLowerCase()}s found`}
            description="Create a card to track status, visits or warranty, and payments."
            action={
              canTenant(me.role, 'cards.create') ? (
                <Button variant="primary" onClick={openCreateModal}>
                  + New card
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((card) => {
              const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
              return (
                <Link key={card.id} href={`/cards/${card.id}`} className="block min-w-0">
                  <SurfaceCard className="flex min-w-0 flex-col gap-2.5 transition-colors hover:border-[var(--cd-border-strong)]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-medium text-[var(--cd-text-muted)]">
                          {card.number}
                        </p>
                        <p className="truncate text-sm font-semibold text-[var(--cd-text)]">
                          {card.customer_name}
                        </p>
                        <p className="truncate text-xs text-[var(--cd-text-muted)]">
                          {card.item}
                          {!hideClinicNotes && card.issue ? ` · ${card.issue}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <StatusPill tone={CARD_TONE[card.status]}>
                          {getStatusLabel(card.status)}
                        </StatusPill>
                        {card.overdue ? <StatusPill tone="red">Overdue</StatusPill> : null}
                      </div>
                    </div>

                    {/* 5-step segmented progress bar */}
                    <div className="grid grid-cols-5 gap-1" aria-hidden="true">
                      {CARD_STATUS_KEYS.map((k, idx) => (
                        <div
                          key={k}
                          className={`h-1 rounded-full ${
                            idx <= stepIdx ? 'bg-[var(--cd-accent)]' : 'bg-[var(--cd-border)]'
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--cd-text-muted)]">
                      <span>
                        Balance{' '}
                        <strong className="font-mono text-[var(--cd-text)]">
                          {formatMoney(card.balance_minor, currency)}
                        </strong>
                        {card.due_on ? ` · Due ${String(card.due_on).slice(0, 10)}` : ''}
                      </span>
                      {preset?.has_visits && card.visits_total !== null ? (
                        <span className="font-mono">
                          Visits {card.visits_used}/{card.visits_total}
                        </span>
                      ) : preset?.has_warranty && card.warranty_days !== null ? (
                        <span className="font-mono">Warranty {card.warranty_days}d</span>
                      ) : null}
                    </div>
                  </SurfaceCard>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <ModalDialog
        open={createOpen}
        title={`New ${cardLabel.toLowerCase()}`}
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="flex flex-col gap-3">
          {preset?.key === 'clinic' ? (
            <p className="rounded-md bg-[var(--cd-status-blue-bg)] px-3 py-2 text-xs text-[var(--cd-status-blue-fg)]">
              Do not record medical diagnoses in card fields. Use neutral visit notes.
            </p>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
              Customer
            </label>
            {customers.length > 0 ? (
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone_e164})
                  </option>
                ))}
              </select>
            ) : (
              <input
                required
                placeholder="Customer UUID"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
              {preset?.item_label ?? 'Item or reference'}
            </label>
            <input
              required
              value={itemText}
              onChange={(e) => setItemText(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
          </div>

          {!hideClinicNotes ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                {preset?.issue_label ?? 'Issue or note'}
              </label>
              <input
                value={issueText}
                onChange={(e) => setIssueText(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                Total ({currency})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                Advance ({currency})
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={advanceRupees}
                onChange={(e) => setAdvanceRupees(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                Due date
              </label>
              <input
                type="date"
                value={dueOn}
                onChange={(e) => setDueOn(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
            {preset?.has_visits ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                  Visits total
                </label>
                <input
                  type="number"
                  min={1}
                  value={visitsTotal}
                  onChange={(e) => setVisitsTotal(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                  Warranty days
                </label>
                <input
                  type="number"
                  min={0}
                  value={warrantyDays}
                  onChange={(e) => setWarrantyDays(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Creating...' : 'Create card'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </AppShell>
  );
}

export default function CardsPage() {
  return (
    <Suspense fallback={null}>
      <CardsPageContent />
    </Suspense>
  );
}
