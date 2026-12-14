'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ClipboardCheck, Plus, Wrench } from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import {
  CounterHeroPeekIllustration,
  ListCard,
  OverlapHeroCard,
  SegmentedArcGauge,
  SegmentedProgress,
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

  const intakeColumn = cards.filter((c) => c.status === 'new');
  const activeColumn = cards.filter((c) => c.status === 'working' || c.status === 'waiting');
  const finishedColumn = cards.filter((c) => c.status === 'ready' || c.status === 'closed');

  const renderColumn = (
    heading: string,
    badgeTone: PillTone,
    list: OwnCardRow[],
    emptyText: string,
  ) => (
    <SurfaceCard tone="warm" className="flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between px-1">
        <h2 className="font-[family-name:var(--cd-font-display)] text-base font-extrabold text-[var(--cd-text)]">
          {heading}
        </h2>
        <StatusPill tone={badgeTone}>{list.length}</StatusPill>
      </div>
      {list.length === 0 ? (
        <p className="rounded-[22px] bg-[var(--cd-surface)] p-4 text-xs text-[var(--cd-text-muted)]">
          {emptyText}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((card) => {
            const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
            return (
              <Link
                key={card.id}
                href={`${links.cards}/${card.id}`}
                className="cd-hover-lift block rounded-[24px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-4 shadow-[var(--cd-shadow-card)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--cd-orange-text)]">
                    {card.number}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--cd-text-muted)]">
                    {formatDateInZone(card.updated_at, tz)}
                  </span>
                </div>
                <p className="mt-1.5 truncate font-[family-name:var(--cd-font-display)] text-base font-bold text-[var(--cd-text)]">
                  {card.item}
                </p>
                <p className="truncate text-xs text-[var(--cd-text-muted)]">
                  {card.customer_name}
                  {card.issue ? ` · ${card.issue}` : ''}
                </p>
                <div className="mt-3">
                  <SegmentedProgress
                    currentStep={stepIdx + 1}
                    totalSteps={CARD_STATUS_KEYS.length}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </SurfaceCard>
  );

  return (
    <AppShell
      title={`${practitionerLabel} workbench`}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          {canTenant(me.role, 'appointments.create') ? (
            <Link
              href={`${links.appointments}?new=1`}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--cd-cta)] pl-5 pr-2 text-sm font-bold text-white shadow-[var(--cd-shadow-orange)] transition-transform hover:-translate-y-0.5"
            >
              <span>My appointment</span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[var(--cd-cta)]">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </span>
            </Link>
          ) : null}
          <Link
            href={links.updates}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-5 text-sm font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5"
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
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
          {/* Hero Moment: Ref 2 Overlapping Forest Bench + Ref 1 Segmented Bench Gauge */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-[1.25fr_0.75fr]">
            <OverlapHeroCard
              tone="forest"
              className="mt-0 flex flex-col justify-between gap-5 p-6 sm:p-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <TiltedLabelTag tone="mint">{practitionerLabel} Personal Bench</TiltedLabelTag>
                  <h2 className="mt-4 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-white sm:text-4xl">
                    {me.user.name} ·{' '}
                    <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                      Job Pipeline
                    </span>
                  </h2>
                  <p className="mt-1.5 text-sm text-white/75">
                    Focused only on your assigned {cardLabel.toLowerCase()}s &amp; time slots.
                  </p>
                </div>
                <CounterHeroPeekIllustration className="hidden h-28 w-40 sm:block" />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/14 px-3.5 py-1.5 text-xs font-bold text-white">
                  <Wrench className="h-3.5 w-3.5 text-[#B7E8C0]" aria-hidden="true" />
                  {today.counters.appointments_today} appts today
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF9A6B] px-3.5 py-1.5 text-xs font-bold text-[#1D1F1E]">
                  {intakeColumn.length + activeColumn.length} in progress
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B7E8C0] px-3.5 py-1.5 text-xs font-bold text-[#06301D]">
                  {finishedColumn.length} ready / done
                </span>
              </div>
            </OverlapHeroCard>

            <SurfaceCard className="flex flex-col justify-center">
              <SegmentedArcGauge
                value={finishedColumn.length}
                max={Math.max(1, cards.length)}
                displayValue={`${finishedColumn.length}/${cards.length}`}
                eyebrow="Bench done"
                label={`${cards.length} assigned`}
                sublabel="Ready & closed cards"
                tone="highlight"
              />
            </SurfaceCard>
          </section>

          {/* 3-Column Job Execution Pipeline */}
          <section aria-label="Service card pipeline" className="grid gap-4 md:grid-cols-3">
            {renderColumn(
              statusLabels.get('new') ?? 'New / Queued',
              'blue',
              intakeColumn,
              'No newly assigned cards waiting to start.',
            )}
            {renderColumn(
              `${statusLabels.get('working') ?? 'In progress'} / ${statusLabels.get('waiting') ?? 'Waiting'}`,
              'amber',
              activeColumn,
              'No jobs currently active on your bench.',
            )}
            {renderColumn(
              `${statusLabels.get('ready') ?? 'Ready'} / ${statusLabels.get('closed') ?? 'Done'}`,
              'green',
              finishedColumn,
              'Completed and ready cards appear here.',
            )}
          </section>

          <SparkleDivider label="Today's Assigned Appointments" />

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                <CheckCircle2 className="h-5 w-5 text-[var(--cd-accent-text)]" aria-hidden="true" />
                My assigned appointments today
              </h2>
              <Link
                href={links.appointments}
                className="rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
              >
                Open My Appointments
              </Link>
            </div>
            {today.today_schedule.length === 0 ? (
              <SurfaceCard>
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No appointments assigned to you today.
                </p>
              </SurfaceCard>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {today.today_schedule.map((row) => (
                  <ListCard
                    key={row.id}
                    leading={<Avatar name={row.customer_name} tone="mint" />}
                    title={row.customer_name}
                    subtitle={row.service}
                    metric={formatTimeInZone(row.starts_at, tz)}
                    metricSublabel={row.status}
                    action={
                      <StatusPill tone={APPT_TONES[row.status] ?? 'grey'}>{row.status}</StatusPill>
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
