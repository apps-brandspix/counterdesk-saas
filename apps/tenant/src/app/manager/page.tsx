'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, Calendar, Plus, UsersRound } from 'lucide-react';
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
import {
  addDaysToDayKey,
  formatDateInZone,
  formatTimeInZone,
  todayInZone,
} from '../../lib/format';
import { getWorkspaceLinks } from '../../lib/role-routing';

interface TodaySummary {
  counters: {
    appointments_today: number;
    appointments_done: number;
    reminders_tomorrow: number;
    open_cards: number;
    ready_cards: number;
  };
  today_schedule: Array<{
    id: string;
    customer_name: string;
    service: string;
    starts_at: string;
    practitioner_name: string | null;
    status: string;
  }>;
}

interface CardRow {
  id: string;
  number: string;
  customer_name: string;
  item: string;
  status: string;
  overdue: boolean;
  updated_at: string;
}

interface PractitionerLoad {
  practitioner: string;
  total: number;
  done: number;
}

interface TeamRow {
  membership_id: string;
  name: string;
  role: string;
  status: string;
}

const CARD_TONES: Record<string, PillTone> = {
  new: 'blue',
  working: 'amber',
  waiting: 'red',
  ready: 'green',
  closed: 'grey',
};

const APPT_TONES: Record<string, PillTone> = {
  booked: 'blue',
  confirmed: 'green',
  done: 'grey',
  cancelled: 'red',
  no_show: 'amber',
};

export default function ManagerOverviewPage() {
  const { me, authedFetch } = useAuth();
  const [today, setToday] = useState<TodaySummary | null>(null);
  const [cards, setCards] = useState<CardRow[]>([]);
  const [team, setTeam] = useState<TeamRow[]>([]);
  const [workload, setWorkload] = useState<PractitionerLoad[]>([]);
  const [customerCount, setCustomerCount] = useState('0');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadManagerOps = useCallback(async () => {
    if (!me || me.role !== 'manager') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const tz = me.active_tenant?.timezone ?? 'UTC';
    const todayKey = todayInZone(tz);
    const from7d = addDaysToDayKey(todayKey, -6);

    try {
      const [todayRes, cardsRes, teamRes, loadRes, custRes] = await Promise.all([
        authedFetch<TodaySummary>('/api/v1/dashboard/today'),
        authedFetch<{ items: CardRow[] }>('/api/v1/cards?limit=25'),
        authedFetch<{ items: TeamRow[] }>('/api/v1/team'),
        authedFetch<{ items: PractitionerLoad[] }>(
          `/api/v1/reports/appointments_by_practitioner?from=${from7d}&to=${todayKey}`,
        ),
        authedFetch<{ items: Array<{ id: string }>; next_cursor: string | null }>(
          '/api/v1/customers?limit=100',
        ),
      ]);

      setToday(todayRes);
      setCards(cardsRes.items);
      setTeam(teamRes.items.filter((m) => m.status === 'active'));
      setWorkload(loadRes.items);
      setCustomerCount(
        custRes.next_cursor ? `${custRes.items.length}+` : String(custRes.items.length),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load operations overview');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadManagerOps();
  }, [loadManagerOps]);

  if (!me) {
    return null;
  }

  const links = getWorkspaceLinks(me.role);
  const tz = me.active_tenant?.timezone ?? 'UTC';
  const cardLabel = me.preset?.card_label ?? 'Service card';
  const statusLabels = new Map((me.preset?.card_statuses ?? []).map((s) => [s.key, s.label]));
  const attentionCards = cards.filter((c) => c.status !== 'closed');
  const waitingOrOverdue = attentionCards.filter((c) => c.overdue || c.status === 'waiting');

  return (
    <AppShell
      title="Operations overview"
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
          <ErrorBanner message={error} onRetry={() => void loadManagerOps()} />
        </div>
      ) : null}

      {loading || !today ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Operations Header (No billing/plan permissions exposed to Manager) */}
          <SurfaceCard className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-base font-semibold text-[var(--cd-text)]">
                  {me.active_tenant?.name ?? 'Shop operations'}
                </p>
                <StatusPill tone="blue">Operations Manager</StatusPill>
              </div>
              <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                Daily floor coordination, practitioner workload, customer flow, and team operations.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={links.team}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
              >
                <UsersRound className="h-3.5 w-3.5" />
                Team roster
              </Link>
              <Link
                href={links.reports}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Ops reports
              </Link>
            </div>
          </SurfaceCard>

          {/* Operations KPI Row */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Appointments today"
              value={today.counters.appointments_today}
              sublabel={`${today.counters.appointments_done} completed`}
            />
            <StatTile
              label="Open service cards"
              value={today.counters.open_cards}
              sublabel={`${today.counters.ready_cards} ready · ${waitingOrOverdue.length} attention`}
            />
            <StatTile
              label="Active team"
              value={team.length}
              sublabel="On active roster"
            />
            <StatTile
              label="Customers"
              value={customerCount}
              sublabel={`${today.counters.reminders_tomorrow} reminders tomorrow`}
            />
          </section>

          {/* Team Workload (7 days) & Today's Schedule */}
          <section className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                  Team workload (last 7 days)
                </h2>
                <Link href={links.team} className="text-xs font-medium text-[var(--cd-accent-text)]">
                  View team
                </Link>
              </div>
              {workload.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No practitioner appointment load recorded in the last 7 days.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {workload.map((row) => (
                    <li
                      key={row.practitioner}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <span className="truncate text-sm font-medium text-[var(--cd-text)]">
                        {row.practitioner}
                      </span>
                      <span className="font-mono text-xs text-[var(--cd-text-muted)]">
                        {row.done}/{row.total} completed
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                  <Calendar className="h-4 w-4 text-[var(--cd-text-muted)]" />
                  Today&apos;s floor schedule
                </h2>
                <Link
                  href={links.appointments}
                  className="text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  All appointments
                </Link>
              </div>
              {today.today_schedule.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No appointments scheduled today.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {today.today_schedule.slice(0, 6).map((appt) => (
                    <li key={appt.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                          {appt.customer_name} · {appt.service}
                        </p>
                        <p className="truncate text-xs text-[var(--cd-text-muted)]">
                          {formatTimeInZone(appt.starts_at, tz)}
                          {appt.practitioner_name ? ` · ${appt.practitioner_name}` : ''}
                        </p>
                      </div>
                      <StatusPill tone={APPT_TONES[appt.status] ?? 'grey'}>{appt.status}</StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </section>

          {/* Service Card Queue Requiring Attention */}
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                Active {cardLabel.toLowerCase()} queue
              </h2>
              <Link href={links.cards} className="text-xs font-medium text-[var(--cd-accent-text)]">
                Open all cards
              </Link>
            </div>
            {attentionCards.length === 0 ? (
              <p className="text-sm text-[var(--cd-text-muted)]">No open cards in queue.</p>
            ) : (
              <ul className="divide-y divide-[var(--cd-border)]">
                {attentionCards.slice(0, 8).map((card) => (
                  <li key={card.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`${links.cards}/${card.id}`}
                        className="block truncate text-sm font-medium text-[var(--cd-text)] hover:underline"
                      >
                        <span className="font-mono text-xs text-[var(--cd-text-muted)]">
                          {card.number}
                        </span>{' '}
                        {card.customer_name} · {card.item}
                      </Link>
                      <p className="text-xs text-[var(--cd-text-muted)]">
                        Updated {formatDateInZone(card.updated_at, tz)}
                        {card.overdue ? ' · Overdue' : ''}
                      </p>
                    </div>
                    <StatusPill tone={CARD_TONES[card.status] ?? 'grey'}>
                      {statusLabels.get(card.status as never) ?? card.status}
                    </StatusPill>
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
