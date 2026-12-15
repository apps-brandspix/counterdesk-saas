'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  CreditCard,
  Plus,
  Receipt,
  Settings,
  UsersRound,
} from 'lucide-react';
import { canTenant, type TenantRole } from '@counterdesk/contracts/permissions';
import { UsageBar } from '@counterdesk/ui';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  ErrorBanner,
  ForbiddenState,
  LoadingRows,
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
import { getHomeRouteForRole, isBusinessManagerRole } from '../../lib/role-routing';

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
  ready_for_pickup: Array<{
    id: string;
    number: string;
    customer_name: string;
    item: string;
    balance_minor: number;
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
  created_at: string;
  balance_minor: number;
}

interface TeamRow {
  membership_id: string;
  user_id: string;
  name: string;
  role: TenantRole;
  status: string;
}

const APPT_TONES: Record<string, PillTone> = {
  booked: 'blue',
  confirmed: 'green',
  done: 'grey',
  cancelled: 'red',
  no_show: 'amber',
};

export default function BusinessOverviewPage() {
  const { me, authedFetch } = useAuth();
  const [today, setToday] = useState<TodaySummary | null>(null);
  const [upcoming, setUpcoming] = useState<AppointmentRow[]>([]);
  const [recentCards, setRecentCards] = useState<CardRow[]>([]);
  const [completedCards30d, setCompletedCards30d] = useState<{
    closed_count: number;
    closed_revenue_minor: number;
  }>({ closed_count: 0, closed_revenue_minor: 0 });
  const [customerCountLabel, setCustomerCountLabel] = useState<string>('0');
  const [teamMembers, setTeamMembers] = useState<TeamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!me || !isBusinessManagerRole(me.role)) {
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
      const [todayRes, upcomingRes, cardsRes, customersRes, summaryRes, teamRes] =
        await Promise.all([
          authedFetch<TodaySummary>('/api/v1/dashboard/today'),
          authedFetch<{ items: AppointmentRow[] }>(
            `/api/v1/appointments?from=${encodeURIComponent(nowIso)}&to=${encodeURIComponent(plus14Iso)}&limit=50`,
          ),
          authedFetch<{ items: CardRow[] }>('/api/v1/cards?limit=10'),
          authedFetch<{ items: Array<{ id: string }>; next_cursor: string | null }>(
            '/api/v1/customers?limit=100',
          ),
          canTenant(me.role, 'reports.view')
            ? authedFetch<{
                items: Array<{ closed_count?: number; closed_revenue_minor?: number }>;
              }>(`/api/v1/reports/cards_summary?from=${from30d}&to=${todayKey}`)
            : Promise.resolve({ items: [] }),
          canTenant(me.role, 'team.view')
            ? authedFetch<{ items: TeamRow[] }>('/api/v1/team')
            : Promise.resolve({ items: [] }),
        ]);

      setToday(todayRes);
      setUpcoming(
        upcomingRes.items.filter((a) => a.status === 'booked' || a.status === 'confirmed'),
      );
      setRecentCards(cardsRes.items);
      setCustomerCountLabel(
        customersRes.next_cursor ? `${customersRes.items.length}+` : String(customersRes.items.length),
      );
      const summaryRow = (summaryRes.items ?? [])[0];
      setCompletedCards30d({
        closed_count: Number(summaryRow?.closed_count ?? 0),
        closed_revenue_minor: Number(summaryRow?.closed_revenue_minor ?? 0),
      });
      setTeamMembers(teamRes.items.filter((m) => m.status === 'active'));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load business overview');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (!me) {
    return null;
  }

  const role = me.role;
  const tenant = me.active_tenant;
  const tz = tenant?.timezone ?? 'UTC';
  const currency = tenant?.currency ?? 'INR';
  const cardLabel = me.preset?.card_label ?? 'Service card';

  if (!isBusinessManagerRole(role)) {
    return (
      <AppShell title="Business overview">
        <ForbiddenState message="Business overview is available only to Shop Owners and Managers." />
        <div className="mt-4">
          <Link
            href={getHomeRouteForRole(role)}
            className="inline-flex min-h-[48px] items-center rounded-full bg-[var(--cd-accent)] px-5 text-sm font-medium text-[var(--cd-accent-fg)]"
          >
            Go to My Dashboard
          </Link>
        </div>
      </AppShell>
    );
  }

  const statusLabels = new Map(
    (me.preset?.card_statuses ?? []).map((s) => [s.key, s.label]),
  );

  return (
    <AppShell
      title={role === 'owner' ? 'Business overview' : 'Operations overview'}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/bookings?new=1"
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full bg-[var(--cd-accent)] px-5 text-sm font-medium text-[var(--cd-accent-fg)] hover:bg-[var(--cd-accent-hover)]"
          >
            <Plus className="h-4 w-4" />
            Appointment
          </Link>
          <Link
            href="/cards?new=1"
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] hover:bg-[var(--cd-surface-muted)]"
          >
            <Plus className="h-4 w-4" />
            {cardLabel}
          </Link>
          {canTenant(role, 'billing.view') ? (
            <Link
              href="/billing"
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] hover:bg-[var(--cd-surface-muted)]"
            >
              <Receipt className="h-4 w-4" />
              Billing
            </Link>
          ) : null}
        </div>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadOverview()} />
        </div>
      ) : null}

      {loading || !today ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Business Identity Sage Banner */}
          <SurfaceCard tone="sage" className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-[#083825] dark:text-white">
                  {tenant?.name}
                </h2>
                <StatusPill tone="grey">{me.preset?.label ?? 'Service business'}</StatusPill>
                {me.plan ? (
                  <StatusPill tone={tenant?.status === 'active' ? 'green' : 'blue'}>
                    {me.plan.name} · {tenant?.status}
                  </StatusPill>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-[#0b5c43] dark:text-[#a7f3d0]">
                Signed in as {me.user.name} ({role}) · {tz} · {currency}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/today"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--cd-surface)] px-4 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5"
              >
                Open Today desk
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              {canTenant(role, 'reports.view') ? (
                <Link
                  href="/reports"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--cd-surface)] px-4 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5"
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  Reports
                </Link>
              ) : null}
            </div>
          </SurfaceCard>

          {/* Hero Gauge + Executive Counters */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
            <SurfaceCard className="flex flex-col justify-center">
              <RadialSegmentedGauge
                value={today.counters.appointments_done}
                max={Math.max(1, today.counters.appointments_today)}
                displayValue={`${today.counters.appointments_done}/${today.counters.appointments_today}`}
                eyebrow="Today"
                label="Appointments done"
                sublabel={`${today.counters.ready_cards} ready for pickup`}
                tone="highlight"
              />
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-3">
              <StatTile
                label="Appointments today"
                value={today.counters.appointments_today}
                sublabel={`${today.counters.appointments_done} completed`}
              />
              <StatTile
                label="Upcoming (14d)"
                value={upcoming.length}
                sublabel={
                  upcoming[0]
                    ? `Next ${formatTimeInZone(upcoming[0].starts_at, tz)}`
                    : 'No upcoming bookings'
                }
              />
              <StatTile
                label={`Active ${cardLabel.toLowerCase()}s`}
                value={today.counters.open_cards}
                sublabel={`${today.counters.ready_cards} ready`}
              />
              <StatTile
                label="Completed cards (30d)"
                value={completedCards30d.closed_count}
                sublabel={formatMoney(completedCards30d.closed_revenue_minor, currency)}
              />
              <StatTile
                label="Total customers"
                value={customerCountLabel}
                sublabel={`${formatMoney(today.counters.balance_due_minor, currency)} due`}
              />
            </div>
          </section>

          {/* Business Activity Summary & Team Snapshot */}
          <section className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex min-w-0 flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                    Business activity summary
                  </h2>
                  <p className="text-xs text-[var(--cd-text-muted)]">
                    Workspace usage against your current plan limits
                  </p>
                </div>
                {canTenant(role, 'billing.view') ? (
                  <Link
                    href="/billing"
                    className="text-xs font-medium text-[var(--cd-accent-text)] underline"
                  >
                    Manage plan
                  </Link>
                ) : null}
              </div>

              <div className="flex flex-col gap-3">
                <UsageBar
                  label="Team members"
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

              <div className="grid grid-cols-2 gap-2 border-t border-[var(--cd-border)] pt-3">
                {canTenant(role, 'team.view') ? (
                  <Link
                    href="/team"
                    className="flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--cd-surface-muted)] px-4 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-tinted)]"
                  >
                    <UsersRound className="h-4 w-4 text-[var(--cd-accent-text)]" />
                    <span>Manage team ({teamMembers.length})</span>
                  </Link>
                ) : null}
                {canTenant(role, 'settings.view') ? (
                  <Link
                    href="/shop"
                    className="flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--cd-surface-muted)] px-4 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-tinted)]"
                  >
                    <Settings className="h-4 w-4 text-[var(--cd-accent-text)]" />
                    <span>{role === 'owner' ? 'Business settings' : 'Workspace settings'}</span>
                  </Link>
                ) : null}
              </div>
            </SurfaceCard>

            <SurfaceCard className="flex min-w-0 flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">Active team</h2>
                {canTenant(role, 'team.view') ? (
                  <Link
                    href="/team"
                    className="text-xs font-medium text-[var(--cd-accent-text)]"
                  >
                    View team
                  </Link>
                ) : null}
              </div>
              {teamMembers.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No active team members.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {teamMembers.slice(0, 5).map((m) => (
                    <li
                      key={m.membership_id}
                      className="flex items-center justify-between rounded-[18px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={m.name} />
                        <span className="truncate text-sm font-medium text-[var(--cd-text)]">
                          {m.name}
                        </span>
                      </span>
                      <StatusPill
                        tone={
                          m.role === 'owner'
                            ? 'green'
                            : m.role === 'manager'
                              ? 'blue'
                              : 'grey'
                        }
                      >
                        {m.role}
                      </StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </section>

          {/* Upcoming Appointments & Recent Activity */}
          <section className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex min-w-0 flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                  Upcoming appointments
                </h2>
                <Link
                  href="/bookings"
                  className="text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  All appointments
                </Link>
              </div>
              {upcoming.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No upcoming appointments in the next 14 days.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {upcoming.slice(0, 6).map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                          {a.customer_name} · {a.service}
                        </p>
                        <p className="truncate text-xs text-[var(--cd-text-muted)]">
                          {formatDateInZone(a.starts_at, tz)} at {formatTimeInZone(a.starts_at, tz)}
                          {a.practitioner_name ? ` · ${a.practitioner_name}` : ''}
                        </p>
                      </div>
                      <StatusPill tone={APPT_TONES[a.status] ?? 'grey'}>{a.status}</StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            <SurfaceCard className="flex min-w-0 flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">Recent activity</h2>
                <Link
                  href="/cards"
                  className="text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  All {cardLabel.toLowerCase()}s
                </Link>
              </div>
              {recentCards.length === 0 && today.today_schedule.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No recent service card or booking activity yet.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {recentCards.slice(0, 6).map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <Link
                          href={`/cards/${c.id}`}
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--cd-text)] hover:underline"
                        >
                          <CreditCard className="h-3.5 w-3.5 text-[var(--cd-accent-text)]" />
                          <span className="font-mono">{c.number}</span>
                          <span className="truncate">{c.item}</span>
                        </Link>
                        <p className="truncate text-xs text-[var(--cd-text-muted)]">
                          {c.customer_name} · Updated {formatDateInZone(c.updated_at, tz)}
                        </p>
                      </div>
                      <StatusPill tone={c.status === 'ready' ? 'green' : 'blue'}>
                        {statusLabels.get(c.status as never) ?? c.status}
                      </StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </section>
        </div>
      )}
    </AppShell>
  );
}
