'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ClipboardCheck, Plus, Wrench } from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { SegmentedProgress } from '@counterdesk/ui';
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
    <SurfaceCard className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between px-1">
        <h2 className="font-[family-name:var(--cd-font-display)] text-sm font-semibold text-[var(--cd-text)]">
          {heading}
        </h2>
        <StatusPill tone={badgeTone}>{list.length}</StatusPill>
      </div>
      {list.length === 0 ? (
        <p className="rounded-[18px] bg-[var(--cd-surface-muted)] p-4 text-xs text-[var(--cd-text-muted)]">
          {emptyText}
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {list.map((card) => {
            const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
            return (
              <Link
                key={card.id}
                href={`${links.cards}/${card.id}`}
                className="block rounded-[18px] bg-[var(--cd-surface-muted)] p-3.5 transition-all hover:-translate-y-0.5 hover:bg-[var(--cd-surface-tinted)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--cd-accent-text)]">
                    {card.number}
                  </span>
                  <span className="text-[11px] text-[var(--cd-text-muted)]">
                    {formatDateInZone(card.updated_at, tz)}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-[var(--cd-text)]">
                  {card.item}
                </p>
                <p className="truncate text-xs text-[var(--cd-text-muted)]">
                  {card.customer_name}
                  {card.issue ? ` · ${card.issue}` : ''}
                </p>
                <div className="mt-2.5">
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
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full bg-[var(--cd-accent)] px-5 text-sm font-medium text-[var(--cd-accent-fg)] transition-colors hover:bg-[var(--cd-accent-hover)]"
            >
              <Plus className="h-4 w-4" />
              My appointment
            </Link>
          ) : null}
          <Link
            href={links.updates}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-colors hover:bg-[var(--cd-surface-muted)]"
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
        <div className="flex flex-col gap-5">
          {/* Personal Shift Dark-Emerald Header Card */}
          <SurfaceCard tone="dark" className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-[16px] bg-white/10 text-[#6ee7b7]">
                <Wrench className="h-5 w-5" />
              </span>
              <div className="text-xs">
                <p className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-white">
                  {me.user.name} · Personal Job Pipeline
                </p>
                <p className="text-white/70">
                  Own {cardLabel.toLowerCase()}s &amp; assigned slots only
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <StatusPill tone="blue">
                {today.counters.appointments_today} appts today
              </StatusPill>
              <StatusPill tone="amber">
                {intakeColumn.length + activeColumn.length} in progress
              </StatusPill>
              <StatusPill tone="green">{finishedColumn.length} ready / done</StatusPill>
            </div>
          </SurfaceCard>

          {/* 3-Column Job Execution Pipeline */}
          <section
            aria-label="Service card pipeline"
            className="grid gap-4 md:grid-cols-3"
          >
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

          {/* My Today Schedule Agenda */}
          <SurfaceCard className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--cd-text)]">
                <CheckCircle2 className="h-4 w-4 text-[var(--cd-text-muted)]" />
                My assigned appointments today
              </h2>
              <Link
                href={links.appointments}
                className="text-xs font-medium text-[var(--cd-accent-text)]"
              >
                Open My Appointments
              </Link>
            </div>
            {today.today_schedule.length === 0 ? (
              <p className="text-sm text-[var(--cd-text-muted)]">
                No appointments assigned to you today.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {today.today_schedule.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-2 rounded-[18px] bg-[var(--cd-surface-muted)] p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={row.customer_name} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                          {formatTimeInZone(row.starts_at, tz)} · {row.customer_name}
                        </p>
                        <p className="truncate text-xs text-[var(--cd-text-muted)]">{row.service}</p>
                      </div>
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
