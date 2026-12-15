'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Inbox,
  Layers,
  PackageCheck,
  Plus,
  Wrench,
} from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import { CustomerCombobox } from '../../components/ui/customer-combobox';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorBanner,
  FilterChipRail,
  ListCard,
  LoadingRows,
  ModalDialog,
  PillButton,
  PillSearchBar,
  SegmentedArcGauge,
  SegmentedProgress,
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
  type PillTone,
} from '../../components/ui/primitives';
import { ApiClientError } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { getWorkspaceLinks } from '../../lib/role-routing';
import { formatCount, formatDateInZone, formatMoney, parseMoneyToMinor } from '../../lib/format';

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
  const pathname = usePathname();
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
      router.replace(pathname || getWorkspaceLinks(me.role).cards);
    }
  }, [me, loading, searchParams, openCreateModal, router, pathname]);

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
  // TODO(open-decision): F-11 hide New card for roles without customers.view until practitioner lookup is resolved
  const canCreateCard = canTenant(me.role, 'cards.create') && canTenant(me.role, 'customers.view');

  const getStatusLabel = (key: CardStatusKey) =>
    statuses.find((s) => s.key === key)?.label ?? key;

  const readyCount = items.filter((c) => c.status === 'ready').length;
  const activeCount = items.filter((c) => c.status !== 'closed').length;
  const totalBalanceMinor = items.reduce((sum, c) => sum + c.balance_minor, 0);

  return (
    <AppShell
      title={`${cardLabel}s`}
      primaryAction={
        canCreateCard ? (
          <PillButton variant="orange" withArrow onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            New card
          </PillButton>
        ) : null
      }
    >
      <div className="flex flex-col gap-5">
        {/* Hero Moment: Ref 1 Segmented Gauge + Ref 2 Mint/Forest Queue Overview */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_0.7fr]">
          <SurfaceCard tone="sage" className="flex flex-col justify-between gap-4 p-6">
            <div>
              <TiltedLabelTag tone="dark">{preset?.label ?? 'Service Desk'}</TiltedLabelTag>
              <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold tracking-tight text-[#06301D] dark:text-white sm:text-3xl">
                Track every{' '}
                <span className="font-[family-name:var(--cd-font-serif)] font-normal italic">
                  {cardLabel.toLowerCase()}
                </span>{' '}
                from intake to pickup
              </h2>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-[20px] bg-[var(--cd-surface)] p-3.5 shadow-[var(--cd-shadow-card)]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--cd-text-muted)]">
                  Active
                </p>
                <p className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[var(--cd-text)]">
                  {activeCount}
                </p>
              </div>
              <div className="rounded-[20px] bg-[var(--cd-surface)] p-3.5 shadow-[var(--cd-shadow-card)]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--cd-text-muted)]">
                  Ready
                </p>
                <p className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[var(--cd-accent-text)]">
                  {readyCount}
                </p>
              </div>
              <div className="rounded-[20px] bg-[var(--cd-surface)] p-3.5 shadow-[var(--cd-shadow-card)]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--cd-text-muted)]">
                  Balance due
                </p>
                <p className="mt-1 truncate font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[var(--cd-orange-text)]">
                  {formatMoney(totalBalanceMinor, currency)}
                </p>
              </div>
            </div>
          </SurfaceCard>

          <SurfaceCard className="flex flex-col justify-center">
            <SegmentedArcGauge
              value={readyCount}
              max={Math.max(1, activeCount)}
              displayValue={`${readyCount}/${activeCount}`}
              eyebrow="Ready share"
              label="Ready for pickup"
              sublabel={`${formatCount(items.length, 'card', 'cards')} shown`}
              tone="highlight"
            />
          </SurfaceCard>
        </section>

        <PillSearchBar
          value={query}
          onChange={setQuery}
          placeholder={preset?.search_hint ?? 'Search card no., name or item'}
          ariaLabel={`Search ${cardLabel}`}
        />

        <FilterChipRail
          ariaLabel="Filter service cards by status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            {
              key: 'all',
              label: 'All',
              icon: <Layers className="h-5 w-5" aria-hidden="true" />,
              count: statusFilter === 'all' ? items.length : undefined,
            },
            ...statuses.map((st) => {
              const iconMap: Record<CardStatusKey, React.ReactNode> = {
                new: <Inbox className="h-5 w-5" aria-hidden="true" />,
                working: <Wrench className="h-5 w-5" aria-hidden="true" />,
                waiting: <Clock className="h-5 w-5" aria-hidden="true" />,
                ready: <CheckCircle2 className="h-5 w-5" aria-hidden="true" />,
                closed: <PackageCheck className="h-5 w-5" aria-hidden="true" />,
              };
              return {
                key: st.key,
                label: st.label,
                icon: iconMap[st.key],
                count:
                  statusFilter === 'all'
                    ? items.filter((item) => item.status === st.key).length
                    : statusFilter === st.key
                      ? items.length
                      : undefined,
              };
            }),
          ]}
        />

        {error ? <ErrorBanner message={error} onRetry={() => void loadCards()} /> : null}

        {loading && !hasLoaded ? (
          <LoadingRows count={4} />
        ) : items.length === 0 ? (
          <EmptyState
            title={`No ${cardLabel.toLowerCase()}s found`}
            description="Create a card to track status, visits or warranty, and payments."
            action={
              canCreateCard ? (
                <Button variant="primary" withArrow onClick={openCreateModal}>
                  + New card
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((card) => {
              const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
              const stagePct = Math.round(((stepIdx + 1) / 5) * 100);
              return (
                <Link
                  key={card.id}
                  href={`${getWorkspaceLinks(me.role).cards}/${card.id}`}
                  className="group block min-w-0"
                >
                  <ListCard
                    leading={<Avatar name={card.customer_name} tone="peach" />}
                    title={
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[var(--cd-orange-text)]">
                          {card.number}
                        </span>
                        <span className="truncate">{card.customer_name}</span>
                      </span>
                    }
                    subtitle={
                      <span>
                        {card.item}
                        {!hideClinicNotes && card.issue ? ` · ${card.issue}` : ''}
                      </span>
                    }
                    metric={formatMoney(card.balance_minor, currency)}
                    metricSublabel={`${stagePct}% · ${getStatusLabel(card.status)}`}
                    footer={
                      <div className="flex w-full flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <StatusPill tone={CARD_TONE[card.status]}>
                            {getStatusLabel(card.status)}
                          </StatusPill>
                          {card.overdue ? <StatusPill tone="red">Overdue</StatusPill> : null}
                          <span className="font-mono text-[11px] font-semibold">
                            {preset?.has_visits && card.visits_total !== null
                              ? `${card.visits_used}/${card.visits_total} visits`
                              : preset?.has_warranty && card.warranty_days !== null
                                ? `${card.warranty_days}d warranty`
                                : card.due_on
                                  ? `Due ${formatDateInZone(String(card.due_on), me.active_tenant?.timezone ?? 'UTC')}`
                                  : `Total ${formatMoney(card.amount_minor, currency)}`}
                          </span>
                        </div>
                        <SegmentedProgress currentStep={stepIdx + 1} totalSteps={5} />
                      </div>
                    }
                    action={
                      <span
                        aria-hidden="true"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--cd-surface-muted)] text-[var(--cd-text)] transition-colors group-hover:bg-[var(--cd-orange)] group-hover:text-white"
                      >
                        <ArrowUpRight className="h-4 w-4" />
                      </span>
                    }
                  />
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
            <label
              htmlFor="card-customer-combobox"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Customer
            </label>
            <CustomerCombobox
              id="card-customer-combobox"
              required
              value={customerId}
              onChange={setCustomerId}
              initialCustomers={customers}
            />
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
