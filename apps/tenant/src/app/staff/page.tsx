'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Clock,
  CreditCard,
  Plus,
  UserCheck,
  Users,
} from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import {
  ListCard,
  SegmentedArcGauge,
  SegmentedProgress,
  SparkleDivider,
  TileCard,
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
          <ErrorBanner message={error} onRetry={() => void loadStaffDesk()} />
        </div>
      ) : null}

      {loading || !today ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Hero Row: Ref 1 Segmented Shift Gauge + Ref 2 TileCards with corner '+' action */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-[330px_1fr]">
            <SurfaceCard className="flex flex-col justify-center">
              <div className="mb-2 flex items-center justify-between">
                <TiltedLabelTag tone="mint">Reception Desk</TiltedLabelTag>
                <span className="font-mono text-xs font-bold text-[var(--cd-orange-text)]">
                  {completedWork} handoffs
                </span>
              </div>
              <SegmentedArcGauge
                value={today.counters.appointments_done}
                max={Math.max(1, today.counters.appointments_today)}
                displayValue={`${today.counters.appointments_done}/${today.counters.appointments_today}`}
                eyebrow="Check-ins"
                label={`${today.counters.ready_cards} ready for pickup`}
                sublabel={`${pendingCards.length} cards in progress`}
                tone="highlight"
              />
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Link href={`${links.appointments}?new=1`} className="block">
                <TileCard
                  tone="default"
                  cornerAction={
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cd-cta)] text-white shadow-sm">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </span>
                  }
                >
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] bg-[var(--cd-surface-tinted)] text-[var(--cd-accent-text)]">
                    <CalendarPlus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="mt-4 font-[family-name:var(--cd-font-display)] text-lg font-extrabold">
                    Book walk-in / slot
                  </p>
                  <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                    {today.counters.appointments_today} today · {today.counters.appointments_done}{' '}
                    done
                  </p>
                </TileCard>
              </Link>

              <Link href={`${links.cards}?new=1`} className="block">
                <TileCard
                  tone="peach"
                  cornerAction={
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[var(--cd-orange-text)] shadow-sm">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </span>
                  }
                >
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] bg-white text-[var(--cd-orange-text)]">
                    <CreditCard className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="mt-4 font-[family-name:var(--cd-font-display)] text-lg font-extrabold">
                    Open {cardLabel.toLowerCase()}
                  </p>
                  <p className="mt-1 text-xs opacity-80">
                    {pendingCards.length} active · {today.counters.ready_cards} ready
                  </p>
                </TileCard>
              </Link>

              {canTenant(me.role, 'customers.view') ? (
                <Link href={links.customers} className="block">
                  <TileCard
                    tone="mint"
                    cornerAction={
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#06301D] text-white">
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    }
                  >
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] bg-[#06301D] text-[#B7E8C0]">
                      <Users className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="mt-4 font-[family-name:var(--cd-font-display)] text-lg font-extrabold">
                      Customer lookup
                    </p>
                    <p className="mt-1 text-xs opacity-80">Directory &amp; WhatsApp</p>
                  </TileCard>
                </Link>
              ) : null}

              <Link href={links.today} className="block">
                <TileCard
                  tone="default"
                  cornerAction={
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cd-charcoal)] text-white">
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  }
                >
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] bg-[var(--cd-charcoal)] text-[#B7E8C0]">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="mt-4 font-[family-name:var(--cd-font-display)] text-lg font-extrabold">
                    Today desk
                  </p>
                  <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                    {completedWork} shift handoffs
                  </p>
                </TileCard>
              </Link>
            </div>
          </section>

          <SparkleDivider label="Check-Ins & Pickup Handoffs" />

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-3.5 lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[var(--cd-text)]">
                  <UserCheck className="h-5 w-5 text-[var(--cd-accent-text)]" aria-hidden="true" />
                  Reception check-in queue
                </h2>
                <Link
                  href={links.appointments}
                  className="rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
                >
                  Bookings calendar
                </Link>
              </div>
              {today.today_schedule.length === 0 ? (
                <SurfaceCard className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--cd-surface-tinted)] text-[var(--cd-accent-text)]">
                      <Clock className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[var(--cd-text)]">
                        Counter is clear for walk-ins
                      </p>
                      <p className="text-xs text-[var(--cd-text-muted)]">
                        No scheduled check-ins remaining today.
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`${links.appointments}?new=1`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--cd-cta)] px-4 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add check-in
                  </Link>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-3">
                  {today.today_schedule.map((item) => (
                    <ListCard
                      key={item.id}
                      leading={<Avatar name={item.customer_name} tone="mint" />}
                      title={item.customer_name}
                      subtitle={item.service}
                      metric={formatTimeInZone(item.starts_at, tz)}
                      metricSublabel={item.status}
                      action={
                        <StatusPill tone={APPT_TONES[item.status] ?? 'grey'}>
                          {item.status}
                        </StatusPill>
                      }
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3.5 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[var(--cd-text)]">
                  Pickup &amp; {cardLabel.toLowerCase()} handoffs
                </h2>
                <Link
                  href={links.cards}
                  className="rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
                >
                  All cards
                </Link>
              </div>
              {activeCards.length === 0 ? (
                <SurfaceCard>
                  <p className="text-sm text-[var(--cd-text-muted)]">No active cards in queue.</p>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-3">
                  {[...activeCards]
                    .sort((a, b) => (a.status === 'ready' ? -1 : b.status === 'ready' ? 1 : 0))
                    .slice(0, 6)
                    .map((card) => {
                      const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
                      const stageLabel = statusLabels.get(card.status) ?? card.status;
                      return (
                        <Link key={card.id} href={`${links.cards}/${card.id}`} className="block">
                          <ListCard
                            leading={<Avatar name={card.customer_name} tone="peach" />}
                            title={`${card.number} · ${card.customer_name}`}
                            subtitle={`${card.item} · ${formatDateInZone(card.updated_at, tz)}`}
                            metric={`Step ${stepIdx + 1}/5`}
                            metricSublabel={stageLabel}
                            footer={
                              <div className="w-44">
                                <SegmentedProgress
                                  currentStep={stepIdx + 1}
                                  totalSteps={CARD_STATUS_KEYS.length}
                                />
                              </div>
                            }
                            action={
                              <StatusPill tone={CARD_TONES[card.status]}>{stageLabel}</StatusPill>
                            }
                          />
                        </Link>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
