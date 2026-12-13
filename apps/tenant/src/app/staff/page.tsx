'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, CreditCard, Plus, UserCheck, Users } from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { SegmentedProgress } from '@counterdesk/ui';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  ErrorBanner,
  LoadingRows,
  RadialSegmentedGauge,
  StatusPill,
  SurfaceCard,
  type PillTone,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { formatDateInZone, formatTimeInZone } from '../../lib/format';
import { getWorkspaceLinks } from '../../lib/role-routing';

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

interface StaffCardRow {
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

export default function StaffDashboardPage() {
  const { me, authedFetch } = useAuth();
  const [today, setToday] = useState<TodayWorkData | null>(null);
  const [cards, setCards] = useState<StaffCardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStaffDesk = useCallback(async () => {
    if (!me || me.role !== 'staff') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [todayRes, cardsRes] = await Promise.all([
        authedFetch<TodayWorkData>('/api/v1/dashboard/today'),
        authedFetch<{ items: StaffCardRow[] }>('/api/v1/cards?limit=30'),
      ]);
      setToday(todayRes);
      setCards(cardsRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load staff workbench');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadStaffDesk();
  }, [loadStaffDesk]);

  if (!me) {
    return null;
  }

  const links = getWorkspaceLinks(me.role);
  const tz = me.active_tenant?.timezone ?? 'UTC';
  const cardLabel = me.preset?.card_label ?? 'Service card';
  const statusLabels = new Map((me.preset?.card_statuses ?? []).map((s) => [s.key, s.label]));

  const activeCards = cards.filter((c) => c.status !== 'closed');
  const pendingCards = activeCards.filter(
    (c) => c.status === 'new' || c.status === 'working' || c.status === 'waiting',
  );
  const completedWork =
    (today?.counters.appointments_done ?? 0) +
    cards.filter((c) => c.status === 'ready' || c.status === 'closed').length;

  return (
    <AppShell
      title="Front-desk workbench"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`${links.appointments}?new=1`}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full bg-[var(--cd-accent)] px-5 text-sm font-medium text-[var(--cd-accent-fg)] transition-colors hover:bg-[var(--cd-accent-hover)]"
          >
            <Plus className="h-4 w-4" />
            Appointment
          </Link>
          <Link
            href={`${links.cards}?new=1`}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-colors hover:bg-[var(--cd-surface-muted)]"
          >
            <Plus className="h-4 w-4" />
            {cardLabel}
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadStaffDesk()} />
        </div>
      ) : null}

      {loading || !today ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Hero Gauge + Front-Desk Quick Intake Dock */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_1fr]">
            <SurfaceCard className="flex flex-col justify-center">
              <RadialSegmentedGauge
                value={today.counters.appointments_done}
                max={Math.max(1, today.counters.appointments_today)}
                displayValue={`${today.counters.appointments_done}/${today.counters.appointments_today}`}
                eyebrow="Front desk"
                label="Today check-ins"
                sublabel={`${completedWork} shift handoffs`}
                tone="highlight"
              />
            </SurfaceCard>

            <div className="grid gap-3 md:grid-cols-3">
              <Link href={`${links.appointments}?new=1`} className="block">
                <SurfaceCard className="flex h-full flex-col justify-between gap-3 transition-transform hover:-translate-y-0.5">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-[16px] bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]">
                    <CalendarPlus className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-[family-name:var(--cd-font-display)] text-base font-bold text-[var(--cd-text)]">
                      Book walk-in / slot
                    </p>
                    <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                      {today.counters.appointments_today} scheduled today ({today.counters.appointments_done} done)
                    </p>
                  </div>
                </SurfaceCard>
              </Link>

              <Link href={`${links.cards}?new=1`} className="block">
                <SurfaceCard tone="warm" className="flex h-full flex-col justify-between gap-3 transition-transform hover:-translate-y-0.5">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-[16px] bg-[var(--cd-highlight-subtle)] text-[var(--cd-highlight-text)]">
                    <CreditCard className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-[family-name:var(--cd-font-display)] text-base font-bold text-[var(--cd-text)]">
                      Open new {cardLabel.toLowerCase()}
                    </p>
                    <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                      {pendingCards.length} in progress · {today.counters.ready_cards} ready for pickup
                    </p>
                  </div>
                </SurfaceCard>
              </Link>

              {canTenant(me.role, 'customers.view') ? (
                <Link href={links.customers} className="block">
                  <SurfaceCard tone="sage" className="flex h-full flex-col justify-between gap-3 transition-transform hover:-translate-y-0.5">
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-[16px] bg-white/80 text-[#083825]">
                      <Users className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="font-[family-name:var(--cd-font-display)] text-base font-bold text-[#083825] dark:text-white">
                        Customer intake lookup
                      </p>
                      <p className="mt-1 text-xs text-[#0b5c43] dark:text-[#a7f3d0]">
                        {completedWork} shift handoffs completed
                      </p>
                    </div>
                  </SurfaceCard>
                </Link>
              ) : null}
            </div>
          </div>

          {/* 7/12 Reception Check-In Table + 5/12 Service Card Handoff Queue */}
          <div className="grid gap-4 lg:grid-cols-12">
            <SurfaceCard className="overflow-hidden p-0 lg:col-span-7">
              <div className="flex items-center justify-between px-5 py-4">
                <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                  <UserCheck className="h-4 w-4 text-[var(--cd-accent-text)]" />
                  Reception check-in queue (Today)
                </h2>
                <Link
                  href={links.today}
                  className="rounded-full bg-[var(--cd-surface-tinted)] px-3 py-1 text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  Open Today desk
                </Link>
              </div>
              {today.today_schedule.length === 0 ? (
                <p className="p-4 text-sm text-[var(--cd-text-muted)]">No appointments today.</p>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Reception check-in queue"
                  className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
                >
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]">
                        <th className="px-4 py-2.5">Slot</th>
                        <th className="px-4 py-2.5">Customer</th>
                        <th className="px-4 py-2.5">Service</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {today.today_schedule.map((item) => (
                        <tr
                          key={item.id}
                          className="border-b border-[var(--cd-border)] last:border-b-0"
                        >
                          <td className="px-4 py-2.5 font-mono text-[var(--cd-text)]">
                            {formatTimeInZone(item.starts_at, tz)}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-[var(--cd-text)]">
                            {item.customer_name}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--cd-text-muted)]">
                            {item.service}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusPill tone={APPT_TONES[item.status] ?? 'grey'}>
                              {item.status}
                            </StatusPill>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SurfaceCard>

            <div className="flex flex-col gap-4 lg:col-span-5">
              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                    Active {cardLabel.toLowerCase()} handoffs
                  </h2>
                  <Link
                    href={links.cards}
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    All cards
                  </Link>
                </div>
                {activeCards.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">No active cards in queue.</p>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {activeCards.slice(0, 6).map((card) => {
                      const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
                      return (
                        <li
                          key={card.id}
                          className="rounded-[18px] bg-[var(--cd-surface-muted)] p-3.5 transition-colors hover:bg-[var(--cd-surface-tinted)]"
                        >
                          <Link href={`${links.cards}/${card.id}`} className="block">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <Avatar name={card.customer_name} />
                                <p className="truncate text-sm font-semibold text-[var(--cd-text)]">
                                  <span className="font-mono text-xs text-[var(--cd-accent-text)]">
                                    {card.number}
                                  </span>{' '}
                                  {card.customer_name}
                                </p>
                              </div>
                              <StatusPill tone={CARD_TONES[card.status]}>
                                {statusLabels.get(card.status) ?? card.status}
                              </StatusPill>
                            </div>
                            <p className="mt-1 truncate text-xs text-[var(--cd-text-muted)]">
                              {card.item} · {formatDateInZone(card.updated_at, tz)}
                            </p>
                            <div className="mt-2.5">
                              <SegmentedProgress
                                currentStep={stepIdx + 1}
                                totalSteps={CARD_STATUS_KEYS.length}
                              />
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SurfaceCard>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
