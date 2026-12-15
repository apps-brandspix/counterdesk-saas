'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Check, ChevronLeft, ChevronRight, MessageSquare, Plus } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import { useInstall } from '../../components/install-provider';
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
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
  type PillTone,
} from '../../components/ui/primitives';
import { WhatsAppComposerModal, type TemplateKey } from '../../components/ui/whatsapp-composer';
import {
  canMarkAppointmentDone,
  getAppointmentWhatsAppAction,
} from '../../lib/appointment-actions';
import { ApiClientError } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { getWorkspaceLinks } from '../../lib/role-routing';
import {
  addDaysToDayKey,
  dayKeyInZone,
  formatDateInZone,
  formatMoney,
  formatTimeInZone,
  minorToInput,
  parseMoneyToMinor,
  timeKeyInZone,
  todayInZone,
  weekStartDayKey,
  zonedLocalToIso,
} from '../../lib/format';

type ApptStatus = 'booked' | 'confirmed' | 'done' | 'cancelled' | 'no_show';

interface AppointmentItem {
  id: string;
  customer_id: string;
  customer_name: string;
  customer_phone_e164: string;
  practitioner_user_id: string | null;
  practitioner_name: string | null;
  service: string;
  starts_at: string;
  price_minor: number;
  status: ApptStatus;
  notes: string | null;
  reminder_opened_at: string | null;
  version: number;
}

interface CustomerOption {
  id: string;
  name: string;
  phone_e164: string;
}

interface TeamOption {
  user_id: string;
  name: string;
  role: string;
  status: string;
}

const STATUS_TONE: Record<ApptStatus, PillTone> = {
  booked: 'blue',
  confirmed: 'green',
  done: 'grey',
  cancelled: 'red',
  no_show: 'amber',
};

const STATUS_LABELS: Record<ApptStatus, string> = {
  booked: 'Booked',
  confirmed: 'Confirmed',
  done: 'Done',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};

function BookingsPageContent() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { me, authedFetch } = useAuth();
  const { markBookingSaved } = useInstall();
  const tz = me?.active_tenant?.timezone ?? 'UTC';
  const [selectedDay, setSelectedDay] = useState<string>(() => todayInZone(tz));
  const [statusFilter, setStatusFilter] = useState<ApptStatus | 'all'>('all');
  const [items, setItems] = useState<AppointmentItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const weekCacheRef = useRef<Map<string, { items: AppointmentItem[]; nextCursor: string | null }>>(
    new Map(),
  );
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [team, setTeam] = useState<TeamOption[]>([]);
  const [lookupsReady, setLookupsReady] = useState(false);
  const handledNewRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppointmentItem | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [inlineNewCust, setInlineNewCust] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [service, setService] = useState('');
  const [dateInput, setDateInput] = useState(() => todayInZone(tz));
  const [timeInput, setTimeInput] = useState('10:00');
  const [practitionerId, setPractitionerId] = useState('');
  const [chargeRupees, setChargeRupees] = useState('0');
  const [statusInput, setStatusInput] = useState<ApptStatus>('booked');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const inlineCustKeyRef = useRef<string>(crypto.randomUUID());
  const apptKeyRef = useRef<string>(crypto.randomUUID());
  const createdInlineCustIdRef = useRef<string | null>(null);

  const [composer, setComposer] = useState<{
    open: boolean;
    refId: string;
    templateKey: TemplateKey;
    phoneE164: string;
  }>({ open: false, refId: '', templateKey: 'confirm', phoneE164: '' });

  const weekStart = useMemo(() => weekStartDayKey(selectedDay), [selectedDay]);

  const weekDays = useMemo(() => {
    const days: string[] = [];
    for (let offset = 0; offset < 7; offset += 1) {
      days.push(addDaysToDayKey(weekStart, offset));
    }
    return days;
  }, [weekStart]);

  const loadLookups = useCallback(async () => {
    if (!me) {
      return;
    }
    try {
      if (canTenant(me.role, 'customers.view')) {
        const custRes = await authedFetch<{ items: CustomerOption[] }>('/api/v1/customers?limit=100');
        setCustomers(custRes.items);
      }
      if (canTenant(me.role, 'team.view')) {
        const teamRes = await authedFetch<{ items: TeamOption[] }>('/api/v1/team');
        setTeam(teamRes.items.filter((m) => m.status === 'active'));
      }
    } catch {
      // Lookups failure is surfaced if user opens create modal or via main error
    } finally {
      setLookupsReady(true);
    }
  }, [me, authedFetch]);

  const loadBookings = useCallback(
    async (options?: { force?: boolean; cursor?: string }) => {
      if (!me) {
        return;
      }
      const cacheKey = `${weekStart}:${tz}`;
      if (!options?.force && !options?.cursor) {
        const cached = weekCacheRef.current.get(cacheKey);
        if (cached) {
          setItems(cached.items);
          setNextCursor(cached.nextCursor);
          setLoading(false);
          return;
        }
      }

      if (options?.cursor) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const from = zonedLocalToIso(weekStart, '00:00', tz);
        const to = zonedLocalToIso(addDaysToDayKey(weekStart, 7), '00:00', tz);
        const cursorParam = options?.cursor
          ? `&cursor=${encodeURIComponent(options.cursor)}`
          : '';
        const res = await authedFetch<{ items: AppointmentItem[]; next_cursor?: string | null }>(
          `/api/v1/appointments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&limit=100${cursorParam}`,
        );
        const nextCur = res.next_cursor ?? null;
        if (options?.cursor) {
          setItems((prev) => {
            const merged = [...prev, ...res.items];
            weekCacheRef.current.set(cacheKey, { items: merged, nextCursor: nextCur });
            return merged;
          });
        } else {
          setItems(res.items);
          weekCacheRef.current.set(cacheKey, { items: res.items, nextCursor: nextCur });
        }
        setNextCursor(nextCur);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load appointments');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [me, weekStart, tz, authedFetch],
  );

  useEffect(() => {
    void loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const openCreateModal = useCallback(() => {
    inlineCustKeyRef.current = crypto.randomUUID();
    apptKeyRef.current = crypto.randomUUID();
    createdInlineCustIdRef.current = null;
    setEditing(null);
    setCustomerId(customers[0]?.id ?? '');
    setInlineNewCust(false);
    setNewCustName('');
    setNewCustPhone('');
    setService(me?.preset?.services[0] ?? '');
    setDateInput(selectedDay);
    setTimeInput('10:00');
    setPractitionerId('');
    setChargeRupees('0');
    setStatusInput('booked');
    setNotes('');
    setModalOpen(true);
  }, [customers, me?.preset?.services, selectedDay]);

  useEffect(() => {
    if (!me || !lookupsReady || handledNewRef.current) {
      return;
    }
    if (searchParams.get('new') === '1') {
      handledNewRef.current = true;
      openCreateModal();
      router.replace(pathname || getWorkspaceLinks(me.role).appointments);
    }
  }, [me, lookupsReady, searchParams, openCreateModal, router, pathname]);

  const countsByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const key = dayKeyInZone(item.starts_at, tz);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [items, tz]);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (dayKeyInZone(item.starts_at, tz) !== selectedDay) {
        return false;
      }
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [items, selectedDay, statusFilter, tz]);

  function openEditModal(item: AppointmentItem) {
    setEditing(item);
    setCustomerId(item.customer_id);
    setInlineNewCust(false);
    setService(item.service);
    setDateInput(dayKeyInZone(item.starts_at, tz));
    setTimeInput(timeKeyInZone(item.starts_at, tz));
    setPractitionerId(item.practitioner_user_id ?? '');
    setChargeRupees(minorToInput(item.price_minor, currency));
    setStatusInput(item.status);
    setNotes(item.notes ?? '');
    setModalOpen(true);
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setWarning(null);
    try {
      let targetCustomerId = customerId;
      if (!editing && inlineNewCust) {
        if (createdInlineCustIdRef.current) {
          targetCustomerId = createdInlineCustIdRef.current;
        } else {
          const createdCust = await authedFetch<{ id: string }>('/api/v1/customers', {
            method: 'POST',
            idempotencyKey: inlineCustKeyRef.current,
            body: { name: newCustName, phone: newCustPhone },
          });
          createdInlineCustIdRef.current = createdCust.id;
          targetCustomerId = createdCust.id;
        }
      }

      const startsAt = zonedLocalToIso(dateInput, timeInput, tz);
      const trimmedCharge = chargeRupees.trim();
      const priceMinor = trimmedCharge === '' ? 0 : parseMoneyToMinor(trimmedCharge, currency);
      if (priceMinor === null) {
        setError('Enter a valid non-negative amount with up to 2 decimal places.');
        setSaving(false);
        return;
      }

      if (editing) {
        const res = await authedFetch<{ double_booking_warning?: boolean }>(
          `/api/v1/appointments/${editing.id}`,
          {
            method: 'PATCH',
            ifMatch: editing.version,
            body: {
              service,
              starts_at: startsAt,
              practitioner_user_id: practitionerId || null,
              price_minor: priceMinor,
              status: statusInput,
              notes: notes || null,
            },
          },
        );
        if (res.double_booking_warning) {
          setWarning('Double-booking warning: practitioner already has an appointment at this time.');
        }
      } else {
        const res = await authedFetch<{ double_booking_warning?: boolean }>(
          '/api/v1/appointments',
          {
            method: 'POST',
            idempotencyKey: apptKeyRef.current,
            body: {
              customer_id: targetCustomerId,
              service,
              starts_at: startsAt,
              practitioner_user_id: practitionerId || null,
              price_minor: priceMinor,
              status: statusInput,
              notes: notes || undefined,
            },
          },
        );
        if (res.double_booking_warning) {
          setWarning('Double-booking warning: practitioner already has an appointment at this time.');
        }
      }

      apptKeyRef.current = crypto.randomUUID();
      inlineCustKeyRef.current = crypto.randomUUID();
      createdInlineCustIdRef.current = null;
      if (!editing) {
        markBookingSaved();
      }
      setModalOpen(false);
      await loadBookings({ force: true });
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.code === 'plan_limit_reached') {
        setError(`${err.message} Go to Billing to upgrade.`);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to save appointment');
      }
    } finally {
      setSaving(false);
    }
  };

  const markDone = async (item: AppointmentItem) => {
    try {
      await authedFetch(`/api/v1/appointments/${item.id}`, {
        method: 'PATCH',
        ifMatch: item.version,
        body: { status: 'done' },
      });
      await loadBookings({ force: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update status');
    }
  };

  if (!me) {
    return null;
  }

  const role = me.role;
  const currency = me.active_tenant?.currency ?? 'INR';
  const practitionerLabel = me.preset?.practitioner_label ?? 'Practitioner';

  const shiftWeek = (deltaWeeks: number) => {
    setSelectedDay(addDaysToDayKey(selectedDay, deltaWeeks * 7));
  };
  const selectedDayFormatted = formatDateInZone(zonedLocalToIso(selectedDay, '12:00', tz), tz);

  return (
    <AppShell
      title="Bookings"
      primaryAction={
        canTenant(role, 'appointments.create') ? (
          <Button variant="primary" withArrow onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            New appointment
          </Button>
        ) : null
      }
    >
      {warning ? (
        <div className="mb-4 rounded-[var(--cd-radius-md)] border border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] px-4 py-3 text-sm text-[var(--cd-status-amber-fg)]">
          {warning}
        </div>
      ) : null}

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadBookings({ force: true })} />
        </div>
      ) : null}

      {/* Hero Moment: Forest + Mint 7-Day Strip & Schedule Header */}
      <SurfaceCard tone="dark" className="mb-5 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <TiltedLabelTag tone="mint">Weekly Booking Strip</TiltedLabelTag>
          <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-white sm:text-3xl">
            {selectedDayFormatted}{' '}
            <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
              schedule
            </span>
          </h2>
          <p className="mt-1 text-xs text-white/75">
            {visibleItems.length} bookings shown · Same-slot conflicts warn without blocking
          </p>
        </div>
        {canTenant(role, 'appointments.create') ? (
          <PillButton variant="orange" withArrow onClick={openCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New appointment
          </PillButton>
        ) : null}
      </SurfaceCard>

      {/* Day navigator + 7-day pill strip */}
      <SurfaceCard className="mb-5 flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              aria-label="Previous week"
              className="px-3.5"
              onClick={() => shiftWeek(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="secondary" onClick={() => setSelectedDay(todayInZone(tz))}>
              Today
            </Button>
            <Button
              variant="secondary"
              aria-label="Next week"
              className="px-3.5"
              onClick={() => shiftWeek(1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <span className="font-[family-name:var(--cd-font-display)] text-sm font-bold text-[var(--cd-text)]">
            {selectedDayFormatted}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {weekDays.map((key) => {
            const active = key === selectedDay;
            const count = countsByDay.get(key) ?? 0;
            const dayNum = Number(key.slice(8, 10));
            const weekdayLabel = new Intl.DateTimeFormat('en-IN', {
              timeZone: tz,
              weekday: 'short',
            }).format(new Date(zonedLocalToIso(key, '12:00', tz)));
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDay(key)}
                className={`flex min-h-[68px] flex-col items-center justify-center rounded-[22px] border px-1 py-2 text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                  active
                    ? 'border-[var(--cd-orange)] bg-[var(--cd-orange)] text-[#1D1F1E] shadow-[var(--cd-shadow-orange)]'
                    : 'border-[var(--cd-border)] bg-[var(--cd-surface-warm)] text-[var(--cd-text)] hover:border-[var(--cd-border-strong)]'
                }`}
              >
                <span
                  className={`text-[10px] font-bold uppercase ${
                    active ? 'text-[#1D1F1E]' : 'text-[var(--cd-text-muted)]'
                  }`}
                >
                  {weekdayLabel}
                </span>
                <span className="font-mono text-base font-extrabold">{dayNum}</span>
                <span
                  className={`rounded-full px-2 font-mono text-[10px] font-bold ${
                    active
                      ? 'bg-[#1D1F1E] text-white'
                      : count > 0
                        ? 'bg-[var(--cd-surface-tinted)] text-[var(--cd-accent-text)]'
                        : 'text-[var(--cd-text-muted)]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <FilterChipRail
          ariaLabel="Filter appointments by status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={(['all', 'booked', 'confirmed', 'done', 'cancelled', 'no_show'] as const).map(
            (st) => ({
              key: st,
              label: st === 'all' ? 'All' : STATUS_LABELS[st],
            }),
          )}
        />
      </SurfaceCard>

      {loading ? (
        <LoadingRows count={4} />
      ) : visibleItems.length === 0 ? (
        <EmptyState
          title="No appointments on this day"
          description="Select another date in the 7-day strip or create a new appointment."
          action={
            canTenant(role, 'appointments.create') ? (
              <PillButton variant="orange" withArrow onClick={openCreateModal}>
                + New appointment
              </PillButton>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {visibleItems.map((item) => {
              const waAction = getAppointmentWhatsAppAction(item.status);
              return (
                <li key={item.id}>
                  <ListCard
                    leading={<Avatar name={item.customer_name} tone="mint" />}
                    title={item.customer_name}
                    subtitle={
                      <span>
                        {item.service}
                        {item.practitioner_name ? ` · ${item.practitioner_name}` : ''}
                      </span>
                    }
                    metric={formatTimeInZone(item.starts_at, tz)}
                    metricSublabel={
                      item.price_minor > 0
                        ? formatMoney(item.price_minor, currency)
                        : STATUS_LABELS[item.status]
                    }
                    footer={<StatusPill tone={STATUS_TONE[item.status]}>{STATUS_LABELS[item.status]}</StatusPill>}
                    action={
                      <div className="flex flex-wrap items-center gap-2">
                        {waAction && canTenant(role, 'messages.open_whatsapp') ? (
                          <PillButton
                            variant="orange"
                            className="min-h-[40px] px-3.5 py-1.5 text-xs"
                            onClick={() =>
                              setComposer({
                                open: true,
                                refId: item.id,
                                templateKey: waAction.templateKey,
                                phoneE164: item.customer_phone_e164,
                              })
                            }
                          >
                            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{waAction.label}</span>
                          </PillButton>
                        ) : null}
                        {canMarkAppointmentDone(item.status, item.starts_at, tz) &&
                        canTenant(role, 'appointments.edit') ? (
                          <Button
                            variant="secondary"
                            className="min-h-[40px] px-3.5 py-1.5 text-xs"
                            onClick={() => void markDone(item)}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Done
                          </Button>
                        ) : null}
                        {canTenant(role, 'appointments.edit') ? (
                          <Button
                            variant="ghost"
                            className="min-h-[40px] px-3 py-1.5 text-xs"
                            onClick={() => openEditModal(item)}
                          >
                            Edit
                          </Button>
                        ) : null}
                      </div>
                    }
                  />
                </li>
              );
            })}
          </ul>
          {nextCursor ? (
            <div className="pt-2 text-center">
              <Button
                variant="secondary"
                disabled={loadingMore}
                onClick={() => void loadBookings({ cursor: nextCursor })}
              >
                {loadingMore ? 'Loading...' : 'Load more'}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <ModalDialog
        open={modalOpen}
        title={editing ? 'Edit appointment' : 'New appointment'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="flex flex-col gap-3.5">
          {!editing ? (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-[var(--cd-text-muted)]">Customer</label>
                {canTenant(role, 'customers.create') ? (
                  <button
                    type="button"
                    onClick={() => setInlineNewCust((v) => !v)}
                    className="text-xs font-medium text-[var(--cd-accent-text)] underline"
                  >
                    {inlineNewCust ? 'Pick existing' : '+ New customer'}
                  </button>
                ) : null}
              </div>
              {inlineNewCust ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    required
                    placeholder="Customer name"
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    className="min-h-[44px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                  />
                  <input
                    required
                    type="tel"
                    placeholder="Phone number"
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    className="min-h-[44px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                  />
                </div>
              ) : (
                <CustomerCombobox
                  id="appt-customer-combobox"
                  required
                  value={customerId}
                  onChange={setCustomerId}
                  initialCustomers={customers}
                />
              )}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="appt-service"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Service
            </label>
            <input
              id="appt-service"
              list="preset-services"
              required
              value={service}
              onChange={(e) => setService(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
            <datalist id="preset-services">
              {me.preset?.services.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="appt-date"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Date
              </label>
              <input
                id="appt-date"
                type="date"
                required
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="appt-time"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Time
              </label>
              <input
                id="appt-time"
                type="time"
                required
                value={timeInput}
                onChange={(e) => setTimeInput(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {team.length > 0 ? (
              <div>
                <label
                  htmlFor="appt-prac"
                  className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                >
                  {practitionerLabel}
                </label>
                <select
                  id="appt-prac"
                  value={practitionerId}
                  onChange={(e) => setPractitionerId(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                >
                  <option value="">Unassigned</option>
                  {team.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div>
              <label
                htmlFor="appt-charge"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Expected charge ({currency})
              </label>
              <input
                id="appt-charge"
                type="text"
                inputMode="decimal"
                value={chargeRupees}
                onChange={(e) => setChargeRupees(e.target.value)}
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="appt-status"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Status
            </label>
            <select
              id="appt-status"
              value={statusInput}
              onChange={(e) => setStatusInput(e.target.value as ApptStatus)}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            >
              {(['booked', 'confirmed', 'done', 'cancelled', 'no_show'] as const).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="appt-notes"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Notes
            </label>
            <textarea
              id="appt-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] p-2.5 text-sm"
            />
          </div>

          {error && error.includes('Billing') && canTenant(role, 'billing.view') ? (
            <Link
              href={getWorkspaceLinks(role).billing}
              className="text-xs font-medium text-[var(--cd-accent-text)] underline"
            >
              Open Billing to upgrade plan
            </Link>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save appointment'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <WhatsAppComposerModal
        open={composer.open}
        onClose={() => setComposer((c) => ({ ...c, open: false }))}
        refType="appointment"
        refId={composer.refId}
        templateKey={composer.templateKey}
        phoneE164={composer.phoneE164}
        onLogged={() => void loadBookings({ force: true })}
      />
    </AppShell>
  );
}

export default function BookingsPage() {
  return (
    <Suspense fallback={null}>
      <BookingsPageContent />
    </Suspense>
  );
}
