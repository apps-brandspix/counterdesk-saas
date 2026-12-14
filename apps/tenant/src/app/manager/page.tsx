'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BarChart3, Calendar, Layers, Plus, UsersRound } from 'lucide-react';
import {
  AvatarStack,
  ListCard,
  SegmentedArcGauge,
  SparkleDivider,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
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

  const donePct =
    today && today.counters.appointments_today > 0
      ? Math.round((today.counters.appointments_done / today.counters.appointments_today) * 100)
      : 0;

  return (
    <AppShell
      title="Operations overview"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`${links.appointments}?new=1`}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--cd-cta)] pl-5 pr-2 text-sm font-bold text-white shadow-[var(--cd-shadow-orange)] transition-transform hover:-translate-y-0.5"
          >
            <span>Appointment</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[var(--cd-cta)]">
              <Plus className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>
          <Link
            href={`${links.cards}?new=1`}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-5 text-sm font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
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
          {/* HERO MOMENT: Mint Operations Command Deck + Segmented Shift Gauge */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-[1.25fr_0.75fr]">
            <SurfaceCard tone="sage" className="flex flex-col justify-between gap-5 p-6 sm:p-7">
              <div>
                <TiltedLabelTag tone="dark">Floor Operations Desk</TiltedLabelTag>
                <h2 className="mt-4 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight text-[#06301D] dark:text-white">
                  Shift capacity &amp;{' '}
                  <span className="font-[family-name:var(--cd-font-serif)] font-normal italic">
                    queue control
                  </span>
                </h2>
                <p className="mt-1.5 text-sm text-[#0B4D2E] dark:text-[#B7E8C0]">
                  {today.counters.appointments_done} of {today.counters.appointments_today} today
                  appointments completed · {today.counters.ready_cards} ready for pickup
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[22px] bg-[var(--cd-surface)] p-4 shadow-[var(--cd-shadow-card)]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--cd-text-muted)]">
                    Today slots
                  </span>
                  <p className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[var(--cd-text)]">
                    {today.counters.appointments_today}
                  </p>
                </div>
                <div className="rounded-[22px] bg-[var(--cd-surface)] p-4 shadow-[var(--cd-shadow-card)]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--cd-text-muted)]">
                    Open cards
                  </span>
                  <p className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[var(--cd-text)]">
                    {today.counters.open_cards}
                  </p>
                </div>
                <div className="rounded-[22px] bg-[var(--cd-surface)] p-4 shadow-[var(--cd-shadow-card)]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--cd-text-muted)]">
                    Roster active
                  </span>
                  <p className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[var(--cd-text)]">
                    {team.length}
                  </p>
                </div>
                <div className="rounded-[22px] bg-[var(--cd-surface)] p-4 shadow-[var(--cd-shadow-card)]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--cd-text-muted)]">
                    Directory
                  </span>
                  <p className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[var(--cd-text)]">
                    {customerCount}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <AvatarStack
                  names={team.map((m) => m.name)}
                  caption={`${team.length} staff active on shift`}
                />
                <Link
                  href={links.team}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#06301D] px-4 text-xs font-bold text-white"
                >
                  <UsersRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Manage staff
                </Link>
              </div>
            </SurfaceCard>

            <SurfaceCard className="flex flex-col justify-center">
              <SegmentedArcGauge
                value={today.counters.appointments_done}
                max={Math.max(1, today.counters.appointments_today)}
                displayValue={`${today.counters.appointments_done}/${today.counters.appointments_today}`}
                eyebrow="Floor pace"
                label={`${donePct}% of today's goal`}
                sublabel={`${today.counters.ready_cards} ready for pickup`}
                tone="highlight"
              />
            </SurfaceCard>
          </section>

          <SparkleDivider label="Schedule & Card Pipeline" />

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[var(--cd-text)]">
                  <Calendar className="h-5 w-5 text-[var(--cd-accent-text)]" aria-hidden="true" />
                  Today&apos;s floor schedule
                </h2>
                <div className="flex items-center gap-2">
                  <Link
                    href={links.today}
                    className="rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)]"
                  >
                    Today view
                  </Link>
                  <Link
                    href={links.appointments}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--cd-surface-tinted)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)]"
                  >
                    Open calendar
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {today.today_schedule.length === 0 ? (
                <SurfaceCard className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[var(--cd-text)]">
                      No appointments scheduled for today yet
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
                      Book a walk-in or review upcoming floor slots in Bookings.
                    </p>
                  </div>
                  <Link
                    href={`${links.appointments}?new=1`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--cd-cta)] px-4 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Book slot
                  </Link>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-3">
                  {today.today_schedule.map((appt) => (
                    <ListCard
                      key={appt.id}
                      leading={<Avatar name={appt.customer_name} tone="mint" />}
                      title={appt.customer_name}
                      subtitle={`${appt.service} · ${appt.practitioner_name ?? 'Unassigned'}`}
                      metric={formatTimeInZone(appt.starts_at, tz)}
                      metricSublabel={appt.status}
                      action={
                        <StatusPill tone={APPT_TONES[appt.status] ?? 'grey'}>
                          {appt.status}
                        </StatusPill>
                      }
                    />
                  ))}
                </div>
              )}

              <SurfaceCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                    <BarChart3 className="h-4 w-4 text-[var(--cd-orange-text)]" aria-hidden="true" />
                    Practitioner utilization (7 days)
                  </h2>
                  <Link
                    href={links.reports}
                    className="text-xs font-bold text-[var(--cd-accent-text)] hover:underline"
                  >
                    Ops reports
                  </Link>
                </div>
                {workload.length === 0 ? (
                  <p className="rounded-[20px] bg-[var(--cd-surface-muted)] p-4 text-sm text-[var(--cd-text-muted)]">
                    No practitioner appointment load recorded in the last 7 days.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {workload.map((row) => {
                      const pct = row.total > 0 ? Math.round((row.done / row.total) * 100) : 0;
                      return (
                        <div
                          key={row.practitioner}
                          className="rounded-[20px] bg-[var(--cd-surface-warm)] p-3.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-2.5 font-bold text-[var(--cd-text)]">
                              <Avatar name={row.practitioner} size="sm" tone="peach" />
                              {row.practitioner}
                            </span>
                            <span className="font-mono font-bold text-[var(--cd-orange-text)]">
                              {row.done}/{row.total} ({pct}%)
                            </span>
                          </div>
                          <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--cd-surface-muted)]">
                            <div
                              className="h-full rounded-full bg-[var(--cd-orange)]"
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
              <SurfaceCard tone="warm" className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                    <Layers className="h-5 w-5 text-[var(--cd-orange-text)]" aria-hidden="true" />
                    Floor card pipeline
                  </h2>
                  <Link
                    href={links.cards}
                    className="text-xs font-bold text-[var(--cd-accent-text)] hover:underline"
                  >
                    All cards
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {(['new', 'working', 'waiting', 'ready'] as const).map((st) => {
                    const count = attentionCards.filter((c) => c.status === st).length;
                    return (
                      <div
                        key={st}
                        className="rounded-[20px] bg-[var(--cd-surface)] p-3.5 shadow-[var(--cd-shadow-card)]"
                      >
                        <p className="text-[11px] font-semibold text-[var(--cd-text-muted)]">
                          {statusLabels.get(st as never) ?? st}
                        </p>
                        <p className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-[var(--cd-text)]">
                          {count}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {attentionCards.length === 0 ? (
                  <p className="text-xs text-[var(--cd-text-muted)]">No open cards in queue.</p>
                ) : (
                  <div className="flex flex-col gap-2.5 pt-1">
                    {attentionCards.slice(0, 5).map((card) => (
                      <Link key={card.id} href={`${links.cards}/${card.id}`} className="block">
                        <ListCard
                          leading={<Avatar name={card.customer_name} size="sm" tone="mint" />}
                          title={`${card.number} · ${card.customer_name}`}
                          subtitle={`${card.item} · ${formatDateInZone(card.updated_at, tz)}`}
                          action={
                            <StatusPill tone={CARD_TONES[card.status] ?? 'grey'}>
                              {statusLabels.get(card.status as never) ?? card.status}
                            </StatusPill>
                          }
                        />
                      </Link>
                    ))}
                  </div>
                )}
              </SurfaceCard>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
