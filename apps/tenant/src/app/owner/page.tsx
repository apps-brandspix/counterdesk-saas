'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  CreditCard,
  Plus,
  Receipt,
  Settings,
  UsersRound,
} from 'lucide-react';
import { UsageBar } from '@counterdesk/ui';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  ErrorBanner,
  LoadingRows,
  QuickActionBar,
  RadialSegmentedGauge,
  StatTile,
  StatusPill,
  SurfaceCard,
  type PillTone,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import {
  addDaysToDayKey,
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

  const recentActivity = [
    ...recentCards.slice(0, 4).map((c) => ({
      id: `card-${c.id}`,
      title: `${c.number} · ${c.customer_name}`,
      subtitle: `${c.item} · ${statusLabels.get(c.status as never) ?? c.status}`,
      timestamp: c.updated_at,
      href: `${links.cards}/${c.id}`,
    })),
    ...(today?.today_schedule ?? []).slice(0, 3).map((a) => ({
      id: `appt-${a.id}`,
      title: `${a.customer_name} · ${a.service}`,
      subtitle: `${formatTimeInZone(a.starts_at, tz)} · ${a.practitioner_name ?? 'Unassigned'}`,
      timestamp: a.starts_at,
      href: links.appointments,
    })),
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return (
    <AppShell
      title="Owner overview"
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
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-surface-muted)]"
          >
            <Plus className="h-4 w-4" />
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
          {/* Owner Executive Header (tinted sage card inspired by 202902) */}
          <SurfaceCard tone="tinted" className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-[var(--cd-text)]">
                  {tenant?.name ?? 'Your business'}
                </p>
                <StatusPill tone="green">{me.preset?.label ?? 'Service business'}</StatusPill>
                {me.plan ? (
                  <StatusPill tone={tenant?.status === 'active' ? 'green' : 'blue'}>
                    {me.plan.name} · {tenant?.status}
                  </StatusPill>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                Complete tenant control for revenue, operations, team, billing, and business configuration.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={links.reports}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-medium text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-surface-muted)]"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Reports
              </Link>
              <Link
                href={links.billing}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-medium text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-surface-muted)]"
              >
                <Receipt className="h-3.5 w-3.5" />
                Billing
              </Link>
              <Link
                href={links.settings}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-medium text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-surface-muted)]"
              >
                <Settings className="h-3.5 w-3.5" />
                Settings
              </Link>
            </div>
          </SurfaceCard>

          {/* Hero Gauge + 5 Bento KPI Tiles */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr] xl:grid-cols-[360px_1fr]">
            <SurfaceCard tone="warm" className="flex flex-col justify-between gap-4">
              <RadialSegmentedGauge
                value={today.counters.appointments_done}
                max={Math.max(1, today.counters.appointments_today)}
                displayValue={`${today.counters.appointments_done}/${today.counters.appointments_today}`}
                eyebrow="Today at the desk"
                label="Appointments done"
                sublabel={`${upcoming.length} upcoming · ${today.counters.ready_cards} ready`}
                tone="highlight"
              />
              <QuickActionBar
                label={`New ${cardLabel.toLowerCase()}`}
                onClick={() => router.push(`${links.cards}?new=1`)}
              />
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-3">
              <StatTile
                label="Today's appointments"
                value={today.counters.appointments_today}
                sublabel={`${today.counters.appointments_done} done · ${upcoming.length} upcoming`}
              />
              <StatTile
                label="Total customers"
                value={customerCountLabel}
                sublabel="Directory records"
              />
              <StatTile
                label="Active service cards"
                value={today.counters.open_cards}
                sublabel={`${today.counters.ready_cards} ready for pickup`}
              />
              <StatTile
                label="Completed cards (30d)"
                value={closedSummary.closed_count}
                sublabel={`${closedSummary.opened_count} opened`}
              />
              <StatTile
                label="Revenue collected (30d)"
                value={formatMoney(collectedMinor, currency)}
                sublabel={`${formatMoney(today.counters.balance_due_minor, currency)} due`}
              />
            </div>
          </section>

          {/* Revenue & Payment Summary + Plan & Usage */}
          <section className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                  Revenue &amp; payment summary (30d)
                </h2>
                <Link
                  href={links.reports}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--cd-surface-tinted)] px-3 py-1 text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  Open reports
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5">
                  <p className="text-xs text-[var(--cd-text-muted)]">Collected payments</p>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--cd-text)]">
                    {formatMoney(collectedMinor, currency)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--cd-text-muted)]">
                    {paymentRowsCount} payment entries
                  </p>
                </div>
                <div className="rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5">
                  <p className="text-xs text-[var(--cd-text-muted)]">Closed card value</p>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--cd-text)]">
                    {formatMoney(closedSummary.closed_revenue_minor, currency)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--cd-text-muted)]">
                    {closedSummary.closed_count} completed
                  </p>
                </div>
                <div className="rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5">
                  <p className="text-xs text-[var(--cd-text-muted)]">Open balance due</p>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--cd-text)]">
                    {formatMoney(today.counters.balance_due_minor, currency)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--cd-text-muted)]">
                    {today.counters.open_cards} active cards
                  </p>
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">Plan &amp; usage limits</h2>
                <Link
                  href={links.billing}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  Manage billing
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {me.usage ? (
                <div className="flex flex-col gap-3">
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
                <p className="text-sm text-[var(--cd-text-muted)]">Usage meters available on active plan.</p>
              )}
            </SurfaceCard>
          </section>

          {/* Team Activity + Recent Business Activity */}
          <section className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                  <UsersRound className="h-4 w-4 text-[var(--cd-text-muted)]" />
                  Team activity ({teamMembers.length} active)
                </h2>
                <Link href={links.team} className="text-xs font-medium text-[var(--cd-accent-text)]">
                  Manage team
                </Link>
              </div>
              {teamMembers.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No active team members yet.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {teamMembers.slice(0, 6).map((member) => (
                    <li
                      key={member.membership_id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={member.name} />
                        <span className="truncate text-sm font-medium text-[var(--cd-text)]">
                          {member.name}
                        </span>
                      </span>
                      <StatusPill
                        tone={
                          member.role === 'owner'
                            ? 'green'
                            : member.role === 'manager'
                              ? 'blue'
                              : 'grey'
                        }
                      >
                        {member.role}
                      </StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                  <CreditCard className="h-4 w-4 text-[var(--cd-text-muted)]" />
                  Recent business activity
                </h2>
                <Link href={links.today} className="text-xs font-medium text-[var(--cd-accent-text)]">
                  Open Today
                </Link>
              </div>
              {recentActivity.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No recent business events yet.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {recentActivity.slice(0, 6).map((evt) => (
                    <li key={evt.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <Link
                          href={evt.href}
                          className="block truncate text-sm font-medium text-[var(--cd-text)] hover:underline"
                        >
                          {evt.title}
                        </Link>
                        <p className="truncate text-xs text-[var(--cd-text-muted)]">{evt.subtitle}</p>
                      </div>
                      <span className="shrink-0 text-xs text-[var(--cd-text-muted)]">
                        {formatDateInZone(evt.timestamp, tz)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </section>

          {/* Upcoming Bookings Queue */}
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                Upcoming scheduled appointments (14 days)
              </h2>
              <Link
                href={links.appointments}
                className="text-xs font-medium text-[var(--cd-accent-text)]"
              >
                Open schedule
              </Link>
            </div>
            {upcoming.length === 0 ? (
              <p className="text-sm text-[var(--cd-text-muted)]">No upcoming appointments.</p>
            ) : (
              <ul className="divide-y divide-[var(--cd-border)]">
                {upcoming.slice(0, 5).map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                        {row.customer_name} · {row.service}
                      </p>
                      <p className="truncate text-xs text-[var(--cd-text-muted)]">
                        {formatDateInZone(row.starts_at, tz)} · {formatTimeInZone(row.starts_at, tz)}
                        {row.practitioner_name ? ` · ${row.practitioner_name}` : ''}
                      </p>
                    </div>
                    <StatusPill tone={APPT_TONES[row.status] ?? 'grey'}>{row.status}</StatusPill>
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
