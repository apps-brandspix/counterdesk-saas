'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, Calendar, Plus, UsersRound } from 'lucide-react';
import { AppShell } from '../../components/ui/app-shell';
import {
  ErrorBanner,
  LoadingRows,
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
        <div className="flex flex-col gap-5">
          {/* Compact Floor Operations Strip (distinct from Owner executive dashboard) */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-5 text-xs">
              <div>
                <span className="text-[var(--cd-text-muted)]">Today slots</span>
                <p className="font-mono text-base font-semibold text-[var(--cd-text)]">
                  {today.counters.appointments_today}{' '}
                  <span className="text-xs font-normal text-[var(--cd-text-muted)]">
                    ({today.counters.appointments_done} done)
                  </span>
                </p>
              </div>
              <div className="h-8 w-px bg-[var(--cd-border)]" aria-hidden="true" />
              <div>
                <span className="text-[var(--cd-text-muted)]">Active cards</span>
                <p className="font-mono text-base font-semibold text-[var(--cd-text)]">
                  {today.counters.open_cards}{' '}
                  <span className="text-xs font-normal text-[var(--cd-text-muted)]">
                    ({today.counters.ready_cards} ready)
                  </span>
                </p>
              </div>
              <div className="h-8 w-px bg-[var(--cd-border)]" aria-hidden="true" />
              <div>
                <span className="text-[var(--cd-text-muted)]">Staff on roster</span>
                <p className="font-mono text-base font-semibold text-[var(--cd-text)]">
                  {team.length}
                </p>
              </div>
              <div className="h-8 w-px bg-[var(--cd-border)]" aria-hidden="true" />
              <div>
                <span className="text-[var(--cd-text-muted)]">Directory</span>
                <p className="font-mono text-base font-semibold text-[var(--cd-text)]">
                  {customerCount} customers
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={links.team}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] px-3 text-xs font-medium text-[var(--cd-text)] hover:border-[var(--cd-accent)]"
              >
                <UsersRound className="h-3.5 w-3.5" />
                Team roster
              </Link>
              <Link
                href={links.reports}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] px-3 text-xs font-medium text-[var(--cd-text)] hover:border-[var(--cd-accent)]"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Ops reports
              </Link>
            </div>
          </div>

          {/* Asymmetric 7/12 + 5/12 Floor Operations Matrix */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="flex flex-col gap-4 lg:col-span-7">
              <SurfaceCard className="p-0">
                <div className="flex items-center justify-between border-b border-[var(--cd-border)] px-4 py-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                    <Calendar className="h-4 w-4 text-[var(--cd-text-muted)]" />
                    Today&apos;s floor schedule
                  </h2>
                  <Link
                    href={links.appointments}
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    Open calendar
                  </Link>
                </div>
                {today.today_schedule.length === 0 ? (
                  <p className="p-4 text-sm text-[var(--cd-text-muted)]">
                    No appointments scheduled today.
                  </p>
                ) : (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label="Today floor schedule"
                    className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
                  >
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]">
                          <th className="px-4 py-2.5">Time</th>
                          <th className="px-4 py-2.5">Customer &amp; Service</th>
                          <th className="px-4 py-2.5">Assigned</th>
                          <th className="px-4 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {today.today_schedule.map((appt) => (
                          <tr
                            key={appt.id}
                            className="border-b border-[var(--cd-border)] last:border-b-0"
                          >
                            <td className="px-4 py-2.5 font-mono text-[var(--cd-text)]">
                              {formatTimeInZone(appt.starts_at, tz)}
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-[var(--cd-text)]">
                                {appt.customer_name}
                              </p>
                              <p className="text-[var(--cd-text-muted)]">{appt.service}</p>
                            </td>
                            <td className="px-4 py-2.5 text-[var(--cd-text-muted)]">
                              {appt.practitioner_name ?? 'Unassigned'}
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusPill tone={APPT_TONES[appt.status] ?? 'grey'}>
                                {appt.status}
                              </StatusPill>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SurfaceCard>

              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                    Practitioner utilization (7 days)
                  </h2>
                  <Link
                    href={links.reports}
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    Workload breakdown
                  </Link>
                </div>
                {workload.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">
                    No practitioner appointment load recorded in the last 7 days.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {workload.map((row) => {
                      const pct = row.total > 0 ? Math.round((row.done / row.total) * 100) : 0;
                      return (
                        <div key={row.practitioner} className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[var(--cd-text)]">
                              {row.practitioner}
                            </span>
                            <span className="font-mono text-[var(--cd-text-muted)]">
                              {row.done} done / {row.total} total
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cd-border)]">
                            <div
                              className="h-full rounded-full bg-[var(--cd-accent)]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </SurfaceCard>
            </div>

            <div className="flex flex-col gap-4 lg:col-span-5">
              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                    Active {cardLabel.toLowerCase()} queue
                  </h2>
                  <Link
                    href={links.cards}
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    All cards
                  </Link>
                </div>
                {attentionCards.length === 0 ? (
                  <p className="text-sm text-[var(--cd-text-muted)]">No open cards in queue.</p>
                ) : (
                  <ul className="divide-y divide-[var(--cd-border)]">
                    {attentionCards.slice(0, 7).map((card) => (
                      <li key={card.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <Link
                            href={`${links.cards}/${card.id}`}
                            className="block truncate text-sm font-medium text-[var(--cd-text)] hover:underline"
                          >
                            <span className="font-mono text-xs text-[var(--cd-text-muted)]">
                              {card.number}
                            </span>{' '}
                            {card.customer_name}
                          </Link>
                          <p className="truncate text-xs text-[var(--cd-text-muted)]">
                            {card.item} · {formatDateInZone(card.updated_at, tz)}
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

              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">Active roster</h2>
                  <Link
                    href={links.team}
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    Manage staff
                  </Link>
                </div>
                <ul className="divide-y divide-[var(--cd-border)] text-xs">
                  {team.slice(0, 5).map((member) => (
                    <li
                      key={member.membership_id}
                      className="flex items-center justify-between py-2"
                    >
                      <span className="font-medium text-[var(--cd-text)]">{member.name}</span>
                      <span className="capitalize text-[var(--cd-text-muted)]">{member.role}</span>
                    </li>
                  ))}
                </ul>
              </SurfaceCard>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
