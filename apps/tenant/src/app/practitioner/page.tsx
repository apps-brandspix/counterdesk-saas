'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ClipboardCheck, Plus, Wrench } from 'lucide-react';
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

interface OwnCardRow {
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

export default function PractitionerDashboardPage() {
  const { me, authedFetch } = useAuth();
  const [today, setToday] = useState<TodayWorkData | null>(null);
  const [cards, setCards] = useState<OwnCardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWorkbench = useCallback(async () => {
    if (!me || me.role !== 'practitioner') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [todayRes, cardsRes] = await Promise.all([
        authedFetch<TodayWorkData>('/api/v1/dashboard/today'),
        authedFetch<{ items: OwnCardRow[] }>('/api/v1/cards?limit=30'),
      ]);
      setToday(todayRes);
      setCards(cardsRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load workbench');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadWorkbench();
  }, [loadWorkbench]);

  if (!me) {
    return null;
  }

  const links = getWorkspaceLinks(me.role);
  const tz = me.active_tenant?.timezone ?? 'UTC';
  const practitionerLabel = me.preset?.practitioner_label ?? 'Technician';
  const cardLabel = me.preset?.card_label ?? 'Service card';
  const statusLabels = new Map((me.preset?.card_statuses ?? []).map((s) => [s.key, s.label]));

  const activeCards = cards.filter((c) => c.status !== 'closed');
  const pendingWork = activeCards.filter(
    (c) => c.status === 'new' || c.status === 'working' || c.status === 'waiting',
  );
  const completedCards = cards.filter((c) => c.status === 'ready' || c.status === 'closed');
  const completedCount = (today?.counters.appointments_done ?? 0) + completedCards.length;

  const recentUpdates = cards.slice(0, 5);

  return (
    <AppShell
      title="My dashboard"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          {canTenant(me.role, 'appointments.create') ? (
            <Link
              href={`${links.appointments}?new=1`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-[var(--cd-accent-fg)] hover:bg-[var(--cd-accent-hover)]"
            >
              <Plus className="h-4 w-4" />
              My appointment
            </Link>
          ) : null}
          <Link
            href={links.updates}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
          >
            <ClipboardCheck className="h-4 w-4" />
            Work updates
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadWorkbench()} />
        </div>
      ) : null}

      {loading || !today ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Personal Execution Banner */}
          <SurfaceCard className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--cd-status-blue-bg)] text-[var(--cd-status-blue-fg)]">
                <Wrench className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[var(--cd-text)]">
                  {me.user.name} · {practitionerLabel} workbench
                </p>
                <p className="text-xs text-[var(--cd-text-muted)]">
                  Scoped to your assigned appointments and your own {cardLabel.toLowerCase()}s.
                </p>
              </div>
            </div>
            <Link
              href={links.activity}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
            >
              My activity
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </SurfaceCard>

          {/* Personal Execution KPIs */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="My assigned appointments"
              value={today.counters.appointments_today}
              sublabel={`${today.counters.appointments_done} completed today`}
            />
            <StatTile
              label={`My active ${cardLabel.toLowerCase()}s`}
              value={activeCards.length}
              sublabel={`${today.counters.ready_cards} ready`}
            />
            <StatTile
              label="Pending work"
              value={pendingWork.length}
              sublabel="In progress / waiting"
            />
            <StatTile
              label="Completed work"
              value={completedCount}
              sublabel="Done appts & finished cards"
            />
          </section>

          {/* My Active Cards & My Appointments */}
          <section className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                  My active {cardLabel.toLowerCase()}s
                </h2>
                <Link
                  href={links.updates}
                  className="text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  Update status queue
                </Link>
              </div>
              {activeCards.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No open cards assigned to you right now.
                </p>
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
                              {card.item}
                            </p>
                            <StatusPill tone={CARD_TONES[card.status]}>
                              {statusLabels.get(card.status) ?? card.status}
                            </StatusPill>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[var(--cd-text-muted)]">
                            {card.customer_name}
                            {card.overdue ? ' · Overdue' : ''}
                          </p>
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

            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                  <CheckCircle2 className="h-4 w-4 text-[var(--cd-text-muted)]" />
                  My appointments today
                </h2>
                <Link
                  href={links.appointments}
                  className="text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  View all
                </Link>
              </div>
              {today.today_schedule.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No appointments assigned to you today.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {today.today_schedule.slice(0, 6).map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                          {row.customer_name}
                        </p>
                        <p className="truncate text-xs text-[var(--cd-text-muted)]">
                          {formatTimeInZone(row.starts_at, tz)} · {row.service}
                        </p>
                      </div>
                      <StatusPill tone={APPT_TONES[row.status] ?? 'grey'}>{row.status}</StatusPill>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </section>

          {/* Recent Updates */}
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">Recent updates</h2>
              <Link
                href={links.activity}
                className="text-xs font-medium text-[var(--cd-accent-text)]"
              >
                All my activity
              </Link>
            </div>
            {recentUpdates.length === 0 ? (
              <p className="text-sm text-[var(--cd-text-muted)]">No recent work updates.</p>
            ) : (
              <ul className="divide-y divide-[var(--cd-border)]">
                {recentUpdates.map((card) => (
                  <li key={card.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`${links.cards}/${card.id}`}
                        className="block truncate text-sm font-medium text-[var(--cd-text)] hover:underline"
                      >
                        {card.number} · {card.item}
                      </Link>
                      <p className="truncate text-xs text-[var(--cd-text-muted)]">
                        {statusLabels.get(card.status) ?? card.status}
                        {card.issue ? ` · ${card.issue}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-[var(--cd-text-muted)]">
                      {formatDateInZone(card.updated_at, tz)}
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
