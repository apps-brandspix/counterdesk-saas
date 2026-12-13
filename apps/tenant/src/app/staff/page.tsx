'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ClipboardList, Plus, UserCheck, Users } from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { SegmentedProgress } from '@counterdesk/ui';
import { AppShell } from '../../components/ui/app-shell';
import {
  ErrorBanner,
  LoadingRows,
  StatTile,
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
      setError(err instanceof Error ? err.message : 'Failed to load staff dashboard');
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

  const recentActivity = [
    ...cards.slice(0, 4).map((c) => ({
      id: `c-${c.id}`,
      label: `${c.number} · ${c.customer_name}`,
      detail: `${c.item} · ${statusLabels.get(c.status) ?? c.status}`,
      at: c.updated_at,
      href: `${links.cards}/${c.id}`,
    })),
    ...(today?.today_schedule ?? []).slice(0, 3).map((a) => ({
      id: `a-${a.id}`,
      label: `${a.customer_name} · ${a.service}`,
      detail: `${formatTimeInZone(a.starts_at, tz)} · ${a.status}`,
      at: a.starts_at,
      href: links.appointments,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  return (
    <AppShell
      title="My dashboard"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`${links.appointments}?new=1`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-[var(--cd-accent-fg)] hover:bg-[var(--cd-accent-hover)]"
          >
            <Plus className="h-4 w-4" />
            Appointment
          </Link>
          <Link
            href={`${links.cards}?new=1`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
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
        <div className="flex flex-col gap-6">
          {/* Front-desk header */}
          <SurfaceCard className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]">
                <UserCheck className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[var(--cd-text)]">
                  {me.user.name} · Front-desk Staff
                </p>
                <p className="text-xs text-[var(--cd-text-muted)]">
                  {me.active_tenant?.name ?? 'Workspace'} — Check-ins, customer intake, and active{' '}
                  {cardLabel.toLowerCase()} handoffs.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canTenant(me.role, 'customers.view') ? (
                <Link
                  href={links.customers}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
                >
                  <Users className="h-3.5 w-3.5" />
                  Customers
                </Link>
              ) : null}
              <Link
                href={links.activity}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
              >
                My activity
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </SurfaceCard>

          {/* 4 Staff KPIs */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Today's appointments"
              value={today.counters.appointments_today}
              sublabel={`${today.counters.appointments_done} done`}
            />
            <StatTile
              label="Assigned work"
              value={activeCards.length}
              sublabel="Open service cards"
            />
            <StatTile
              label={`Pending ${cardLabel.toLowerCase()}s`}
              value={pendingCards.length}
              sublabel={`${today.counters.ready_cards} ready for pickup`}
            />
            <StatTile
              label="Completed work"
              value={completedWork}
              sublabel="Done appts & ready/closed"
            />
          </section>

          {/* Today's Appointments & Pending Cards */}
          <section className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                  Today&apos;s appointments
                </h2>
                <Link
                  href={links.today}
                  className="text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  Open Today
                </Link>
              </div>
              {today.today_schedule.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No appointments today.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {today.today_schedule.slice(0, 6).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                          {item.customer_name}
                        </p>
                        <p className="truncate text-xs text-[var(--cd-text-muted)]">
                          {formatTimeInZone(item.starts_at, tz)} · {item.service}
                        </p>
                      </div>
                      <StatusPill tone={APPT_TONES[item.status] ?? 'grey'}>{item.status}</StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                  <ClipboardList className="h-4 w-4 text-[var(--cd-text-muted)]" />
                  Pending {cardLabel.toLowerCase()}s
                </h2>
                <Link
                  href={links.cards}
                  className="text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  View all cards
                </Link>
              </div>
              {activeCards.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No open cards assigned.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {activeCards.slice(0, 6).map((card) => {
                    const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
                    return (
                      <li key={card.id} className="py-2.5">
                        <Link href={`${links.cards}/${card.id}`} className="block">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                              <span className="font-mono text-xs text-[var(--cd-text-muted)]">
                                {card.number}
                              </span>{' '}
                              {card.customer_name} · {card.item}
                            </p>
                            <StatusPill tone={CARD_TONES[card.status]}>
                              {statusLabels.get(card.status) ?? card.status}
                            </StatusPill>
                          </div>
                          <div className="mt-2">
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
          </section>

          {/* Recent Activity */}
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">Recent activity</h2>
              <Link
                href={links.activity}
                className="text-xs font-medium text-[var(--cd-accent-text)]"
              >
                Full activity feed
              </Link>
            </div>
            {recentActivity.length === 0 ? (
              <p className="text-sm text-[var(--cd-text-muted)]">No recent front-desk activity.</p>
            ) : (
              <ul className="divide-y divide-[var(--cd-border)]">
                {recentActivity.slice(0, 5).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={item.href}
                        className="block truncate text-sm font-medium text-[var(--cd-text)] hover:underline"
                      >
                        {item.label}
                      </Link>
                      <p className="truncate text-xs text-[var(--cd-text-muted)]">{item.detail}</p>
                    </div>
                    <span className="shrink-0 text-xs text-[var(--cd-text-muted)]">
                      {formatDateInZone(item.at, tz)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>
        </div>
      )}
    </AppShell>
  );
}
