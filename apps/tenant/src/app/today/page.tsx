'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageSquare, Plus } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  QuickActionBar,
  RadialSegmentedGauge,
  StatTile,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/primitives';
import { WhatsAppComposerModal, type TemplateKey } from '../../components/ui/whatsapp-composer';
import { getAppointmentWhatsAppAction } from '../../lib/appointment-actions';
import { useAuth } from '../../lib/auth-context';
import { getWorkspaceLinks } from '../../lib/role-routing';
import { formatCount, formatMoney, formatTimeInZone } from '../../lib/format';

interface TodayData {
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
    customer_phone_e164: string;
    service: string;
    starts_at: string;
    practitioner_name: string | null;
    status: string;
  }>;
  tomorrow_reminders: Array<{
    id: string;
    customer_name: string;
    customer_phone_e164: string;
    service: string;
    starts_at: string;
    reminder_opened_at: string | null;
  }>;
  ready_for_pickup: Array<{
    id: string;
    number: string;
    customer_name: string;
    customer_phone_e164: string;
    item: string;
    balance_minor: number;
    notify_opened_at: string | null;
  }>;
}

export default function TodayPage() {
  const router = useRouter();
  const { me, authedFetch } = useAuth();
  const [data, setData] = useState<TodayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  const [composer, setComposer] = useState<{
    open: boolean;
    refType: 'appointment' | 'service_card';
    refId: string;
    templateKey: TemplateKey;
    phoneE164: string;
  }>({
    open: false,
    refType: 'appointment',
    refId: '',
    templateKey: 'confirm',
    phoneE164: '',
  });

  const loadToday = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch<TodayData>('/api/v1/dashboard/today');
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load Today summary');
    } finally {
      setLoading(false);
    }
  }, [authedFetch]);

  useEffect(() => {
    if (me) {
      void loadToday();
    }
  }, [me, loadToday]);

  const handleLoadSample = async () => {
    setSampleLoading(true);
    try {
      await authedFetch('/api/v1/sample-data', { method: 'POST' });
      await loadToday();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load sample data');
    } finally {
      setSampleLoading(false);
    }
  };

  if (!me) {
    return null;
  }

  const role = me.role;
  const links = getWorkspaceLinks(role);
  const tz = me.active_tenant?.timezone ?? 'UTC';
  const currency = me.active_tenant?.currency ?? 'INR';
  const cardLabel = me.preset?.card_label ?? 'Service card';
  const readyLabel =
    me.preset?.card_statuses.find((s) => s.key === 'ready')?.label ?? 'Ready for pickup';
  const canWhatsApp = canTenant(role, 'messages.open_whatsapp');

  const isEmpty =
    data &&
    data.counters.appointments_today === 0 &&
    data.counters.reminders_tomorrow === 0 &&
    data.counters.open_cards === 0;

  return (
    <AppShell
      title="Today"
      primaryAction={
        <div className="flex items-center gap-2">
          {canTenant(role, 'appointments.create') ? (
            <Link
              href={`${links.appointments}?new=1`}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full bg-[var(--cd-accent)] px-4 text-sm font-medium text-[var(--cd-accent-fg)] transition-colors hover:bg-[var(--cd-accent-hover)]"
            >
              <Plus className="h-4 w-4" />
              Appointment
            </Link>
          ) : null}
          {canTenant(role, 'cards.create') ? (
            <Link
              href={`${links.cards}?new=1`}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-surface-muted)]"
            >
              <Plus className="h-4 w-4" />
              Card
            </Link>
          ) : null}
        </div>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadToday()} />
        </div>
      ) : null}

      {loading || !data ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Hero Gauge + Bento KPI Grid (inspired by 202822 + 202902) */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr] xl:grid-cols-[380px_1fr]">
            <SurfaceCard className="flex flex-col justify-between gap-4">
              <RadialSegmentedGauge
                value={data.counters.appointments_done}
                max={Math.max(1, data.counters.appointments_today)}
                displayValue={`${data.counters.appointments_done}/${data.counters.appointments_today}`}
                eyebrow="Today's progress"
                label="Appointments completed"
                sublabel={
                  data.counters.appointments_today > 0
                    ? `${Math.round((data.counters.appointments_done / data.counters.appointments_today) * 100)}% of today's schedule`
                    : 'No appointments booked yet'
                }
                tone="highlight"
              />
              {canTenant(role, 'appointments.create') ? (
                <QuickActionBar
                  label="Quick book appointment"
                  onClick={() => router.push(`${links.appointments}?new=1`)}
                />
              ) : null}
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <StatTile
                label="Appointments today"
                value={data.counters.appointments_today}
                sublabel={`${data.counters.appointments_done} done`}
              />
              <StatTile
                label="Reminders due"
                value={data.counters.reminders_tomorrow}
                sublabel="for tomorrow"
              />
              <StatTile
                label={`Open ${cardLabel.toLowerCase()}s`}
                value={data.counters.open_cards}
                sublabel={`${data.counters.ready_cards} ready`}
              />
              <SurfaceCard tone="sage" className="flex min-w-0 flex-col justify-center p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#083825] dark:text-[#a7f3d0]">
                  Balance due
                </p>
                <p className="mt-1.5 truncate font-[family-name:var(--cd-font-display)] text-2xl font-bold tabular-nums text-[#083825] dark:text-white sm:text-3xl">
                  {formatMoney(data.counters.balance_due_minor, currency)}
                </p>
                <p className="mt-1 text-xs text-[#0b5c43] dark:text-[#6ee7b7]">
                  on open cards
                </p>
              </SurfaceCard>
            </div>
          </section>

          {isEmpty && canTenant(role, 'settings.edit') ? (
            <EmptyState
              title="No bookings or cards yet"
              description="Load sample records to explore Today, Bookings, Customers, and Cards, or create your first appointment."
              action={
                <Button variant="primary" withArrow disabled={sampleLoading} onClick={handleLoadSample}>
                  {sampleLoading ? 'Loading sample data...' : 'Load sample data'}
                </Button>
              }
            />
          ) : null}

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Today's schedule */}
            <SurfaceCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                  Today&apos;s schedule
                </h2>
                <Link
                  href={links.appointments}
                  className="rounded-full bg-[var(--cd-surface-tinted)] px-3 py-1 text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  View all
                </Link>
              </div>
              {data.today_schedule.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No appointments today.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.today_schedule.map((row) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-2 rounded-[18px] bg-[var(--cd-surface-muted)] p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={row.customer_name} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                            {row.customer_name}
                          </p>
                          <p className="truncate text-xs text-[var(--cd-text-muted)]">
                            {formatTimeInZone(row.starts_at, tz)} · {row.service}
                          </p>
                        </div>
                      </div>
                      {(() => {
                        const waAction = getAppointmentWhatsAppAction(row.status);
                        return waAction && canWhatsApp ? (
                          <Button
                            variant="secondary"
                            className="min-h-[40px] shrink-0 whitespace-nowrap px-3 text-xs"
                            onClick={() =>
                              setComposer({
                                open: true,
                                refType: 'appointment',
                                refId: row.id,
                                templateKey: waAction.templateKey,
                                phoneE164: row.customer_phone_e164,
                              })
                            }
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>{waAction.label}</span>
                          </Button>
                        ) : null;
                      })()}
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            {/* Tomorrow's reminders */}
            <SurfaceCard className="flex flex-col gap-3">
              <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                Tomorrow&apos;s reminders
              </h2>
              {data.tomorrow_reminders.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">
                  No appointments scheduled for tomorrow.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.tomorrow_reminders.map((row) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-2 rounded-[18px] bg-[var(--cd-surface-muted)] p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={row.customer_name} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                            {row.customer_name}
                          </p>
                          <p className="truncate text-xs text-[var(--cd-text-muted)]">
                            {formatTimeInZone(row.starts_at, tz)} · {row.service}
                          </p>
                        </div>
                      </div>
                      {row.reminder_opened_at ? (
                        <StatusPill tone="green">Reminder opened</StatusPill>
                      ) : canWhatsApp ? (
                        <Button
                          variant="secondary"
                          className="min-h-[40px] shrink-0 whitespace-nowrap px-3 text-xs"
                          onClick={() =>
                            setComposer({
                              open: true,
                              refType: 'appointment',
                              refId: row.id,
                              templateKey: 'reminder',
                              phoneE164: row.customer_phone_e164,
                            })
                          }
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>Remind</span>
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            {/* Ready cards */}
            <SurfaceCard className="flex flex-col gap-3 sm:col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                  {readyLabel}
                </h2>
                <Link
                  href={links.cards}
                  className="rounded-full bg-[var(--cd-surface-tinted)] px-3 py-1 text-xs font-medium text-[var(--cd-accent-text)]"
                >
                  {formatCount(data.counters.open_cards, 'open card', 'open cards')}
                </Link>
              </div>
              {data.ready_for_pickup.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No cards waiting for pickup.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.ready_for_pickup.map((card) => (
                    <li
                      key={card.id}
                      className="flex items-center justify-between gap-2 rounded-[18px] bg-[var(--cd-surface-muted)] p-3"
                    >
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
                          {card.item} · Balance {formatMoney(card.balance_minor, currency)}
                        </p>
                      </div>
                      {card.notify_opened_at ? (
                        <StatusPill tone="green">Message opened</StatusPill>
                      ) : canWhatsApp ? (
                        <Button
                          variant="secondary"
                          className="min-h-[40px] shrink-0 whitespace-nowrap px-3 text-xs"
                          onClick={() =>
                            setComposer({
                              open: true,
                              refType: 'service_card',
                              refId: card.id,
                              templateKey: 'status',
                              phoneE164: card.customer_phone_e164,
                            })
                          }
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>Notify</span>
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </section>
        </div>
      )}

      <WhatsAppComposerModal
        open={composer.open}
        onClose={() => setComposer((c) => ({ ...c, open: false }))}
        refType={composer.refType}
        refId={composer.refId}
        templateKey={composer.templateKey}
        phoneE164={composer.phoneE164}
        onLogged={() => void loadToday()}
      />
    </AppShell>
  );
}
