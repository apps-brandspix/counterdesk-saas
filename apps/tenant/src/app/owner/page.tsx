'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CreditCard,
  Plus,
  Receipt,
  Settings,
  UsersRound,
} from 'lucide-react';
import {
  AnimatedNumber,
  AvatarStack,
  ListCard,
  SegmentedArcGauge,
  SegmentedProgress,
  SparkleDivider,
  TiltedLabelTag,
  UsageBar,
} from '@counterdesk/ui';
import { CARD_STATUS_KEYS } from '@counterdesk/contracts/domain';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  ErrorBanner,
  LoadingRows,
  QuickActionBar,
  StatTile,
  StatusPill,
  SurfaceCard,
  type PillTone,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import {
  addDaysToDayKey,
  formatCount,
  formatDateInZone,
  formatMoney,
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
    balance_due_minor: number;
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

interface AppointmentRow {
  id: string;
  customer_name: string;
  service: string;
  starts_at: string;
  practitioner_name: string | null;
  status: 'booked' | 'confirmed' | 'done' | 'cancelled' | 'no_show';
}

interface CardRow {
  id: string;
  number: string;
  customer_name: string;
  item: string;
  status: string;
  updated_at: string;
  balance_minor: number;
}

interface TeamRow {
  membership_id: string;
  user_id: string;
  name: string;
  role: string;
  status: string;
}

const APPT_TONES: Record<string, PillTone> = {
  booked: 'blue',
  confirmed: 'green',
  done: 'grey',
  cancelled: 'red',
  no_show: 'amber',
};

export default function OwnerOverviewPage() {
  const router = useRouter();
  const { me, authedFetch } = useAuth();
  const [today, setToday] = useState<TodaySummary | null>(null);
  const [upcoming, setUpcoming] = useState<AppointmentRow[]>([]);
  const [recentCards, setRecentCards] = useState<CardRow[]>([]);
  const [closedSummary, setClosedSummary] = useState<{
    opened_count: number;
    closed_count: number;
    closed_revenue_minor: number;
  }>({ opened_count: 0, closed_count: 0, closed_revenue_minor: 0 });
  const [collectedMinor, setCollectedMinor] = useState(0);
  const [paymentRowsCount, setPaymentRowsCount] = useState(0);
  const [customerCountLabel, setCustomerCountLabel] = useState('0');
  const [teamMembers, setTeamMembers] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOwnerOverview = useCallback(async () => {
    if (!me || me.role !== 'owner') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const tz = me.active_tenant?.timezone ?? 'UTC';
    const todayKey = todayInZone(tz);
    const from30d = addDaysToDayKey(todayKey, -29);
    const nowIso = new Date().toISOString();
    const plus14Iso = new Date(Date.now() + 14 * 86400 * 1000).toISOString();

    try {
      const [todayRes, upcomingRes, cardsRes, customersRes, summaryRes, revenueRes, teamRes] =
        await Promise.all([
          authedFetch<TodaySummary>('/api/v1/dashboard/today'),
          authedFetch<{ items: AppointmentRow[] }>(
            `/api/v1/appointments?from=${encodeURIComponent(nowIso)}&to=${encodeURIComponent(plus14Iso)}&limit=50`,
          ),
          authedFetch<{ items: CardRow[] }>('/api/v1/cards?limit=10'),
          authedFetch<{ items: Array<{ id: string }>; next_cursor: string | null }>(
            '/api/v1/customers?limit=100',
          ),
          authedFetch<{
            items: Array<{
              opened_count?: number;
              closed_count?: number;
              closed_revenue_minor?: number;
            }>;
          }>(`/api/v1/reports/cards_summary?from=${from30d}&to=${todayKey}`),
          authedFetch<{ items: Array<{ collected_minor?: number }> }>(
            `/api/v1/reports/revenue?from=${from30d}&to=${todayKey}`,
          ),
          authedFetch<{ items: TeamRow[] }>('/api/v1/team'),
        ]);

      setToday(todayRes);
      setUpcoming(
        upcomingRes.items.filter((a) => a.status === 'booked' || a.status === 'confirmed'),
      );
      setRecentCards(cardsRes.items);
      setCustomerCountLabel(
        customersRes.next_cursor ? `${customersRes.items.length}+` : String(customersRes.items.length),
      );
      const summary = summaryRes.items[0];
      setClosedSummary({
        opened_count: Number(summary?.opened_count ?? 0),
        closed_count: Number(summary?.closed_count ?? 0),
        closed_revenue_minor: Number(summary?.closed_revenue_minor ?? 0),
      });
      const collected = revenueRes.items.reduce(
        (sum, row) => sum + Number(row.collected_minor ?? 0),
        0,
      );
      setCollectedMinor(collected);
      setPaymentRowsCount(revenueRes.items.length);
      setTeamMembers(teamRes.items.filter((m) => m.status === 'active'));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load owner dashboard');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadOwnerOverview();
  }, [loadOwnerOverview]);

  if (!me) {
    return null;
  }

  const links = getWorkspaceLinks(me.role);
  const tenant = me.active_tenant;
  const tz = tenant?.timezone ?? 'UTC';
  const currency = tenant?.currency ?? 'INR';
  const cardLabel = me.preset?.card_label ?? 'Service card';
  const statusLabels = new Map((me.preset?.card_statuses ?? []).map((s) => [s.key, s.label]));

  const apptGoal = Math.max(1, today?.counters.appointments_today ?? 0);
  const apptDone = today?.counters.appointments_done ?? 0;
  const apptPct =
    today && today.counters.appointments_today > 0
      ? Math.round((apptDone / today.counters.appointments_today) * 100)
      : 0;

  return (
    <AppShell
      title="Owner overview"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`${links.appointments}?new=1`}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--cd-cta)] pl-5 pr-2 text-sm font-bold text-white shadow-[var(--cd-shadow-orange)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            <span>Appointment</span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[var(--cd-cta)]">
              <Plus className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>
          <Link
            href={`${links.cards}?new=1`}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-5 text-sm font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {cardLabel}
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadOwnerOverview()} />
        </div>
      ) : null}

      {loading || !today ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* HERO MOMENT: Ref 1 Segmented Arc Gauge + Ref 2 Forest Revenue & Team Command Card */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_1fr] xl:grid-cols-[390px_1fr]">
            {/* Ref 1 Cream Card with Segmented Arc Gauge + QuickActionBar */}
            <SurfaceCard className="flex flex-col justify-between gap-5">
              <div className="flex items-center justify-between">
                <TiltedLabelTag tone="orange">Today&apos;s Pulse</TiltedLabelTag>
                <span className="font-mono text-xs font-bold text-[var(--cd-accent-text)]">
                  {formatDateInZone(todayInZone(tz), tz)}
                </span>
              </div>

              <SegmentedArcGauge
                value={apptDone}
                max={apptGoal}
                displayValue={`${apptDone}/${today.counters.appointments_today}`}
                eyebrow="Appointments"
                label={`${apptPct}% of today's goal`}
                sublabel={`${today.counters.ready_cards} ${cardLabel.toLowerCase()}s ready`}
                tone="highlight"
              />

              <QuickActionBar
                label={`Create new ${cardLabel.toLowerCase()}`}
                onClick={() => router.push(`${links.cards}?new=1`)}
              />
            </SurfaceCard>

            {/* Ref 2 Forest Deep Revenue & Team Stage */}
            <SurfaceCard
              tone="dark"
              className="flex flex-col justify-between gap-6 bg-[radial-gradient(circle_at_top_right,rgba(183,232,192,0.22),transparent_55%)] p-6 sm:p-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#B7E8C0] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#06301D]">
                      {me.preset?.label ?? 'Service business'}
                    </span>
                    {me.plan ? (
                      <span className="rounded-full bg-white/14 px-3.5 py-1 text-[11px] font-semibold text-white">
                        {me.plan.name} · {tenant?.status}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="mt-4 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                    {tenant?.name ?? 'Your business'}{' '}
                    <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                      desk
                    </span>
                  </h2>
                  <p className="mt-1.5 text-sm text-white/75">
                    Revenue, service card throughput, team seats, and subscription health.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={links.reports}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white/12 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/22"
                  >
                    <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Reports
                  </Link>
                  <Link
                    href={links.billing}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white/12 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/22"
                  >
                    <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                    Billing
                  </Link>
                  <Link
                    href={links.settings}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-[#06301D] shadow-sm transition-transform hover:-translate-y-0.5"
                  >
                    <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                    Settings
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-[24px] bg-white/10 p-4 backdrop-blur-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/70">
                    Collected (30d)
                  </p>
                  <p className="mt-1.5 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold tabular-nums text-white sm:text-3xl">
                    {formatMoney(collectedMinor, currency)}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#B7E8C0]">
                    {paymentRowsCount} payment entries
                  </p>
                </div>
                <div className="rounded-[24px] bg-white/10 p-4 backdrop-blur-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/70">
                    Closed card value
                  </p>
                  <p className="mt-1.5 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold tabular-nums text-white sm:text-3xl">
                    {formatMoney(closedSummary.closed_revenue_minor, currency)}
                  </p>
                  <p className="mt-1 text-xs text-white/75">
                    {closedSummary.closed_count} completed (30d)
                  </p>
                </div>
                <div className="rounded-[24px] bg-[#B7E8C0] p-4 text-[#06301D]">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B4D2E]">
                    Open balance due
                  </p>
                  <p className="mt-1.5 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold tabular-nums sm:text-3xl">
                    {formatMoney(today.counters.balance_due_minor, currency)}
                  </p>
                  <p className="mt-1 text-xs font-bold text-[#9A2E04]">
                    {formatCount(today.counters.open_cards, 'active card', 'active cards')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/12 pt-4">
                <AvatarStack
                  dark
                  names={teamMembers.map((m) => m.name)}
                  extraLabel={teamMembers.length > 4 ? `+${teamMembers.length - 4}` : undefined}
                  caption={`${teamMembers.length} active team members`}
                />
                <Link
                  href={links.today}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[var(--cd-cta)] pl-5 pr-2 text-xs font-bold text-white shadow-[var(--cd-shadow-orange)] transition-transform hover:-translate-y-0.5"
                >
                  <span>Open Today desk</span>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white text-[var(--cd-cta)]">
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              </div>
            </SurfaceCard>
          </section>

          {/* KPI Stat Tiles + Plan Capacity */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-3.5 lg:col-span-7">
              <StatTile
                label="Today slots"
                value={today.counters.appointments_today}
                sublabel={`${today.counters.appointments_done} done · ${upcoming.length} upcoming`}
              />
              <StatTile
                label={`Active ${cardLabel.toLowerCase()}s`}
                value={today.counters.open_cards}
                sublabel={`${today.counters.ready_cards} ready for pickup`}
                tone="warm"
              />
              <StatTile
                label="Completed (30d)"
                value={closedSummary.closed_count}
                sublabel={`${closedSummary.opened_count} opened`}
                tone="sage"
              />
              <StatTile
                label="Customers"
                value={customerCountLabel}
                sublabel="Directory total"
                tone="peach"
              />
            </div>

            <SurfaceCard tone="warm" className="flex flex-col justify-between gap-4 lg:col-span-5">
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                    Plan capacity &amp; limits
                  </h2>
                  <Link
                    href={links.billing}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
                  >
                    Manage
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
                {me.usage ? (
                  <div className="mt-4 flex flex-col gap-3.5">
                    <UsageBar
                      label="Team seats"
                      used={me.usage.users}
                      limit={me.plan?.limits.max_users ?? null}
                    />
                    <UsageBar
                      label="Monthly appointments"
                      used={me.usage.appointments_this_month}
                      limit={me.plan?.limits.max_appointments_per_month ?? null}
                    />
                    <UsageBar
                      label={`Open ${cardLabel.toLowerCase()}s`}
                      used={me.usage.open_cards}
                      limit={me.plan?.limits.max_open_cards ?? null}
                    />
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-[var(--cd-text-muted)]">
                    Usage meters available on active plan.
                  </p>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-[var(--cd-border)] pt-3 text-xs text-[var(--cd-text-muted)]">
                <span>Active team seats</span>
                <span className="font-mono font-bold text-[var(--cd-text)]">
                  <AnimatedNumber value={teamMembers.length} /> active
                </span>
              </div>
            </SurfaceCard>
          </section>

          <SparkleDivider label="Active Jobs & Schedule" />

          {/* Ref 1 Soft List Cards for Active Service Cards + Upcoming Bookings */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-3.5 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[var(--cd-text)]">
                  <CreditCard className="h-5 w-5 text-[var(--cd-orange-text)]" aria-hidden="true" />
                  Active {cardLabel.toLowerCase()}s
                </h2>
                <Link
                  href={links.cards}
                  className="rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
                >
                  View all cards
                </Link>
              </div>

              {recentCards.length === 0 ? (
                <SurfaceCard>
                  <p className="text-sm text-[var(--cd-text-muted)]">No active service cards yet.</p>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-3">
                  {recentCards.slice(0, 4).map((card) => {
                    const stepIdx = Math.max(0, CARD_STATUS_KEYS.indexOf(card.status as never));
                    const stageLabel = statusLabels.get(card.status as never) ?? card.status;
                    return (
                      <Link key={card.id} href={`${links.cards}/${card.id}`} className="block">
                        <ListCard
                          leading={<Avatar name={card.customer_name} tone="peach" />}
                          title={`${card.number} · ${card.customer_name}`}
                          subtitle={card.item}
                          metric={formatMoney(card.balance_minor, currency)}
                          metricSublabel={`${Math.round(((stepIdx + 1) / CARD_STATUS_KEYS.length) * 100)}% stage · ${stageLabel}`}
                          footer={
                            <div className="w-40">
                              <SegmentedProgress
                                currentStep={stepIdx + 1}
                                totalSteps={CARD_STATUS_KEYS.length}
                              />
                            </div>
                          }
                          action={
                            <StatusPill tone={card.status === 'ready' ? 'green' : 'amber'}>
                              {stageLabel}
                            </StatusPill>
                          }
                        />
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3.5 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[var(--cd-text)]">
                  <Calendar className="h-5 w-5 text-[var(--cd-accent-text)]" aria-hidden="true" />
                  Upcoming bookings
                </h2>
                <Link
                  href={links.appointments}
                  className="rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
                >
                  Open schedule
                </Link>
              </div>

              {upcoming.length === 0 ? (
                <SurfaceCard>
                  <p className="text-sm text-[var(--cd-text-muted)]">
                    No upcoming appointments scheduled in the next 14 days.
                  </p>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-3">
                  {upcoming.slice(0, 4).map((row) => (
                    <Link key={row.id} href={links.appointments} className="block">
                      <ListCard
                        leading={<Avatar name={row.customer_name} tone="mint" />}
                        title={row.customer_name}
                        subtitle={row.service}
                        metric={formatTimeInZone(row.starts_at, tz)}
                        metricSublabel={formatDateInZone(row.starts_at, tz)}
                        footer={<span>{row.practitioner_name ?? 'Unassigned'}</span>}
                        action={
                          <StatusPill tone={APPT_TONES[row.status] ?? 'grey'}>{row.status}</StatusPill>
                        }
                      />
                    </Link>
                  ))}
                </div>
              )}

              {/* Team Quick Strip */}
              <SurfaceCard tone="warm" className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-[16px] bg-[var(--cd-surface)] text-[var(--cd-accent-text)] shadow-xs">
                    <UsersRound className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-[family-name:var(--cd-font-display)] text-sm font-bold text-[var(--cd-text)]">
                      Team &amp; Permissions
                    </p>
                    <p className="text-xs text-[var(--cd-text-muted)]">
                      {teamMembers.length} active roles configured
                    </p>
                  </div>
                </div>
                <Link
                  href={links.team}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--cd-charcoal)] px-4 text-xs font-bold text-white"
                >
                  Manage team
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </SurfaceCard>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
