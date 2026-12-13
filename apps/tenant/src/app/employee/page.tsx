'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ClipboardList, Plus, Wrench } from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { SegmentedProgress } from '@counterdesk/ui';
import { AppShell } from '../../components/ui/app-shell';
import {
  ErrorBanner,
  ForbiddenState,
  LoadingRows,
  StatTile,
  StatusPill,
  SurfaceCard,
  type PillTone,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { formatCount, formatDateInZone, formatTimeInZone, todayInZone } from '../../lib/format';
import { isEmployeeRole } from '../../lib/role-routing';

interface TodayWorkData {
  counters: {
    appointments_today: number;
    appointments_done: number;
    open_cards: number;
    ready_cards: number;
  };
  today_schedule: Array<{
    id: string;
    customer_name: string;
    service: string;
    starts_at: string;
    status: string;
  }>;
}

interface AssignedCardRow {
  id: string;
  number: string;
  customer_name: string;
  item: string;
  issue: string | null;
  status: CardStatusKey;
  overdue: boolean;
  due_on: string | null;
  updated_at: string;
}

const APPT_TONES: Record<string, PillTone> = {
  booked: 'blue',
  confirmed: 'green',
  done: 'grey',
  cancelled: 'red',
  no_show: 'amber',
};

const CARD_TONES: Record<CardStatusKey, PillTone> = {
  new: 'blue',
  working: 'amber',
  waiting: 'red',
  ready: 'green',
  closed: 'grey',
};

export default function EmployeeDashboardPage() {
  const { me, authedFetch } = useAuth();
  const [today, setToday] = useState<TodayWorkData | null>(null);
  const [cards, setCards] = useState<AssignedCardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWorkstation = useCallback(async () => {
    if (!me || !isEmployeeRole(me.role)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [todayRes, cardsRes] = await Promise.all([
        authedFetch<TodayWorkData>('/api/v1/dashboard/today'),
        authedFetch<{ items: AssignedCardRow[] }>('/api/v1/cards?limit=30'),
      ]);
      setToday(todayRes);
      setCards(cardsRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load workstation');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadWorkstation();
  }, [loadWorkstation]);

  if (!me) {
    return null;
  }

  const role = me.role;
  if (!isEmployeeRole(role)) {
    return (
      <AppShell title="My dashboard">
        <ForbiddenState message="This workstation view is designed for Staff and Practitioners." />
        <div className="mt-4">
          <Link
            href="/overview"
            className="inline-flex min-h-[48px] items-center rounded-full bg-[var(--cd-accent)] px-5 text-sm font-medium text-[var(--cd-accent-fg)]"
          >
            Go to Business Overview
          </Link>
        </div>
      </AppShell>
    );
  }

  const tz = me.active_tenant?.timezone ?? 'UTC';
  const isPractitioner = role === 'practitioner';
  const practitionerLabel = me.preset?.practitioner_label ?? 'Technician';
  const cardLabel = me.preset?.card_label ?? 'Service card';
  const statusLabels = new Map((me.preset?.card_statuses ?? []).map((s) => [s.key, s.label]));

  const activeCards = cards.filter((c) => c.status !== 'closed');
  const pendingCards = activeCards.filter(
    (c) => c.status === 'new' || c.status === 'working' || c.status === 'waiting',
  );
  const pendingAppts = (today?.today_schedule ?? []).filter(
    (a) => a.status === 'booked' || a.status === 'confirmed',
  );
  const completedCardsCount = cards.filter((c) => c.status === 'closed' || c.status === 'ready').length;
  const workCompletedCount = (today?.counters.appointments_done ?? 0) + completedCardsCount;
  const pendingTasksCount = pendingAppts.length + pendingCards.length;

  // Practitioners cannot view/create customers, so + Card is shown only when customers.view is permitted
  const canCreateCardWithPicker = canTenant(role, 'cards.create') && canTenant(role, 'customers.view');

  return (
    <AppShell
      title="My dashboard"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          {canTenant(role, 'appointments.create') ? (
            <Link
              href="/bookings?new=1"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-[var(--cd-accent-fg)] hover:bg-[var(--cd-accent-hover)]"
            >
              <Plus className="h-4 w-4" />
              {isPractitioner ? 'My appointment' : 'Appointment'}
            </Link>
          ) : null}
          {canCreateCardWithPicker ? (
            <Link
              href="/cards?new=1"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
            >
              <Plus className="h-4 w-4" />
              {cardLabel}
            </Link>
          ) : null}
        </div>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadWorkstation()} />
        </div>
      ) : null}

      {loading || !today ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Workstation Welcome Strip */}
          <SurfaceCard className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--cd-status-blue-bg)] text-[var(--cd-status-blue-fg)]">
                <Wrench className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[var(--cd-text)]">
                  {me.user.name} · {isPractitioner ? practitionerLabel : 'Front-desk Staff'}
                </p>
                <p className="text-xs text-[var(--cd-text-muted)]">
                  {me.active_tenant?.name} · {formatDateInZone(todayInZone(tz), tz)}
                  {isPractitioner ? ' · Showing your assigned work only' : ' · Daily operations queue'}
                </p>
              </div>
            </div>
            <Link
              href="/activity"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--cd-border)] px-3.5 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
            >
              My activity
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </SurfaceCard>

          {/* 4 Work Counters */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label={isPractitioner ? 'My appointments today' : 'Appointments today'}
              value={today.counters.appointments_today}
              sublabel={`${today.counters.appointments_done} completed`}
            />
            <StatTile
              label={isPractitioner ? 'My assigned cards' : `Open ${cardLabel.toLowerCase()}s`}
              value={today.counters.open_cards}
              sublabel={`${today.counters.ready_cards} ready`}
            />
            <StatTile
              label="Pending tasks"
              value={pendingTasksCount}
              sublabel={`${formatCount(pendingAppts.length, 'appt', 'appts')} · ${formatCount(pendingCards.length, 'card', 'cards')}`}
            />
            <StatTile
              label="Work completed"
              value={workCompletedCount}
              sublabel={`${formatCount(today.counters.appointments_done, 'appt', 'appts')} · ${formatCount(completedCardsCount, 'card', 'cards')}`}
            />
          </section>

          {/* Two-column Workstation Layout */}
          <section className="grid gap-4 lg:grid-cols-12">
            {/* Left 7 cols: Assigned Service Cards + Today's Appointments */}
            <div className="flex flex-col gap-4 lg:col-span-7">
              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                    {isPractitioner ? 'My assigned service cards' : `Active ${cardLabel.toLowerCase()}s`}
                  </h2>
                  <Link
                    href="/cards"
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    View all
                  </Link>
                </div>

                {activeCards.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">
                    No active {cardLabel.toLowerCase()}s assigned right now.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {activeCards.slice(0, 6).map((card) => {
                      const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
                      return (
                        <Link
                          key={card.id}
                          href={`/cards/${card.id}`}
                          className="block rounded-md border border-[var(--cd-border)] p-3 transition-colors hover:border-[var(--cd-border-strong)]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono text-xs text-[var(--cd-text-muted)]">
                                {card.number}
                              </p>
                              <p className="truncate text-sm font-semibold text-[var(--cd-text)]">
                                {card.item}
                              </p>
                              <p className="truncate text-xs text-[var(--cd-text-muted)]">
                                {card.customer_name}
                                {card.issue ? ` · ${card.issue}` : ''}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <StatusPill tone={CARD_TONES[card.status]}>
                                {statusLabels.get(card.status) ?? card.status}
                              </StatusPill>
                              {card.overdue ? <StatusPill tone="red">Overdue</StatusPill> : null}
                            </div>
                          </div>
                          <div className="mt-2.5">
                            <SegmentedProgress currentStep={stepIdx + 1} totalSteps={5} />
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </SurfaceCard>

              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                    {isPractitioner ? 'My appointments today' : "Today's appointments"}
                  </h2>
                  <Link
                    href="/bookings"
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    Open schedule
                  </Link>
                </div>
                {today.today_schedule.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">
                    No appointments scheduled for today.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--cd-border)]">
                    {today.today_schedule.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                            {a.service} · {a.customer_name}
                          </p>
                          <p className="text-xs text-[var(--cd-text-muted)]">
                            {formatTimeInZone(a.starts_at, tz)}
                          </p>
                        </div>
                        <StatusPill tone={APPT_TONES[a.status] ?? 'grey'}>{a.status}</StatusPill>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>
            </div>

            {/* Right 5 cols: Pending Tasks & Recent Activity */}
            <div className="flex flex-col gap-4 lg:col-span-5">
              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-[var(--cd-accent-text)]" />
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">Pending tasks</h2>
                </div>
                {pendingTasksCount === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">
                    All caught up — no pending jobs or appointments.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--cd-border)]">
                    {pendingCards.slice(0, 4).map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                        <Link href={`/cards/${c.id}`} className="min-w-0 hover:underline">
                          <span className="font-mono font-medium">{c.number}</span> ·{' '}
                          <span className="text-[var(--cd-text)]">{c.item}</span>
                        </Link>
                        <StatusPill tone={CARD_TONES[c.status]}>
                          {statusLabels.get(c.status) ?? c.status}
                        </StatusPill>
                      </li>
                    ))}
                    {pendingAppts.slice(0, 4).map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                        <Link href="/bookings" className="min-w-0 hover:underline">
                          <span className="font-mono">{formatTimeInZone(a.starts_at, tz)}</span> ·{' '}
                          <span className="text-[var(--cd-text)]">{a.service}</span>
                        </Link>
                        <StatusPill tone={APPT_TONES[a.status] ?? 'blue'}>{a.status}</StatusPill>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>

              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[var(--cd-accent-text)]" />
                    <h2 className="text-sm font-semibold text-[var(--cd-text)]">Recent activity</h2>
                  </div>
                  <Link
                    href="/activity"
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    See all
                  </Link>
                </div>
                {cards.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">No recent updates yet.</p>
                ) : (
                  <ul className="divide-y divide-[var(--cd-border)]">
                    {cards.slice(0, 5).map((c) => (
                      <li key={c.id} className="py-2 text-xs">
                        <Link href={`/cards/${c.id}`} className="font-medium text-[var(--cd-text)] hover:underline">
                          {c.number} · {c.item}
                        </Link>
                        <p className="text-[var(--cd-text-muted)]">
                          Status: {statusLabels.get(c.status) ?? c.status} ·{' '}
                          {formatDateInZone(c.updated_at, tz)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
