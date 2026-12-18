'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageSquare, Plus } from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import {
  ListCard,
  PillButton,
  SegmentedArcGauge,
  SparkleDivider,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  QuickActionBar,
  StatTile,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/primitives';
import { WhatsAppComposerModal, type TemplateKey } from '../../components/ui/whatsapp-composer';
import { getAppointmentWhatsAppAction } from '../../lib/appointment-actions';
import { useAuth } from '../../lib/auth-context';
import { getWorkspaceLinks } from '../../lib/role-routing';
import { formatCount, formatMoney, formatTimeInZone } from '../../lib/format';

interface RawTodayData {
  counters: {
    appointments_today?: number;
    today_total?: number;
    appointments_done?: number;
    today_done?: number;
    reminders_tomorrow?: number;
    tomorrow_reminders?: number;
    open_cards?: number;
    ready_cards?: number;
    balance_due_minor: number | null;
  };
  today_schedule?: Array<{
    id: string;
    customer_name: string;
    customer_phone_e164?: string;
    customer_phone?: string;
    service: string;
    starts_at: string;
    practitioner_name?: string | null;
    status: string;
  }>;
  today_appointments?: Array<{
    id: string;
    customer_name: string;
    customer_phone?: string;
    customer_phone_e164?: string;
    service: string;
    starts_at: string;
    practitioner_name?: string | null;
    status: string;
  }>;
  tomorrow_reminders?: Array<{
    id: string;
    customer_name: string;
    customer_phone_e164?: string;
    customer_phone?: string;
    service: string;
    starts_at: string;
    reminder_opened_at: string | null;
  }>;
  ready_for_pickup?: Array<{
    id: string;
    number: string;
    customer_name: string;
    customer_phone_e164?: string;
    customer_phone?: string;
    item: string;
    balance_minor: number;
    notify_opened_at?: string | null;
    message_opened_at?: string | null;
  }>;
  ready_cards?: Array<{
    id: string;
    number: string;
    customer_name: string;
    customer_phone?: string;
    customer_phone_e164?: string;
    item: string;
    balance_minor: number;
    message_opened_at?: string | null;
    notify_opened_at?: string | null;
  }>;
}

interface TodayData {
  counters: {
    appointments_today: number;
    appointments_done: number;
    reminders_tomorrow: number;
    open_cards: number;
    ready_cards: number;
    balance_due_minor: number | null;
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

function normalizeTodayData(raw: RawTodayData): TodayData {
  const schedule = raw.today_schedule ?? raw.today_appointments ?? [];
  const reminders = raw.tomorrow_reminders ?? [];
  const ready = raw.ready_for_pickup ?? raw.ready_cards ?? [];
  return {
    counters: {
      appointments_today: raw.counters.appointments_today ?? raw.counters.today_total ?? 0,
      appointments_done: raw.counters.appointments_done ?? raw.counters.today_done ?? 0,
      reminders_tomorrow: raw.counters.reminders_tomorrow ?? raw.counters.tomorrow_reminders ?? 0,
      open_cards: raw.counters.open_cards ?? 0,
      ready_cards: raw.counters.ready_cards ?? 0,
      balance_due_minor: raw.counters.balance_due_minor ?? null,
    },
    today_schedule: schedule.map((r) => ({
      id: r.id,
      customer_name: r.customer_name,
      customer_phone_e164: r.customer_phone_e164 ?? r.customer_phone ?? '',
      service: r.service,
      starts_at: r.starts_at,
      practitioner_name: r.practitioner_name ?? null,
      status: r.status,
    })),
    tomorrow_reminders: reminders.map((r) => ({
      id: r.id,
      customer_name: r.customer_name,
      customer_phone_e164: r.customer_phone_e164 ?? r.customer_phone ?? '',
      service: r.service,
      starts_at: r.starts_at,
      reminder_opened_at: r.reminder_opened_at ?? null,
    })),
    ready_for_pickup: ready.map((c) => ({
      id: c.id,
      number: c.number,
      customer_name: c.customer_name,
      customer_phone_e164: c.customer_phone_e164 ?? c.customer_phone ?? '',
      item: c.item,
      balance_minor: c.balance_minor,
      notify_opened_at: c.notify_opened_at ?? c.message_opened_at ?? null,
    })),
  };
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
      const res = await authedFetch<RawTodayData>('/api/v1/dashboard/today');
      setData(normalizeTodayData(res));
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

  const pct =
    data && data.counters.appointments_today > 0
      ? Math.round((data.counters.appointments_done / data.counters.appointments_today) * 100)
      : 0;

  return (
    <AppShell
      title="Today"
      primaryAction={
        <div className="flex items-center gap-2">
          {canTenant(role, 'appointments.create') ? (
            <Link
              href={`${links.appointments}?new=1`}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--cd-cta)] pl-5 pr-2 text-sm font-bold text-white shadow-[var(--cd-shadow-orange)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
            >
              <span>Appointment</span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[var(--cd-cta)]">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </span>
            </Link>
          ) : null}
          {canTenant(role, 'cards.create') ? (
            <Link
              href={`${links.cards}?new=1`}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-5 text-sm font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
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
          {/* Ref 1 Hero Segmented Arc Gauge + Stat Tiles */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_1fr] xl:grid-cols-[390px_1fr]">
            <SurfaceCard className="flex flex-col justify-between gap-5">
              <div className="flex items-center justify-between">
                <TiltedLabelTag tone="orange">Live Desk</TiltedLabelTag>
                <span className="text-xs font-bold text-[var(--cd-accent-text)]">
                  {data.counters.ready_cards} ready
                </span>
              </div>
              <SegmentedArcGauge
                value={data.counters.appointments_done}
                max={Math.max(1, data.counters.appointments_today)}
                displayValue={`${data.counters.appointments_done}/${data.counters.appointments_today}`}
                eyebrow="Today's progress"
                label={
                  data.counters.appointments_today > 0
                    ? `${pct}% of today's goal`
                    : 'No appointments booked yet'
                }
                sublabel="Appointments completed"
                tone="highlight"
              />
              {canTenant(role, 'appointments.create') ? (
                <QuickActionBar
                  label="Quick book appointment"
                  onClick={() => router.push(`${links.appointments}?new=1`)}
                />
              ) : null}
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
              <StatTile
                label="Appointments today"
                value={data.counters.appointments_today}
                sublabel={`${data.counters.appointments_done} done`}
              />
              <StatTile
                label="Reminders due"
                value={data.counters.reminders_tomorrow}
                sublabel="for tomorrow"
                tone="peach"
              />
              <StatTile
                label={`Open ${cardLabel.toLowerCase()}s`}
                value={data.counters.open_cards}
                sublabel={`${data.counters.ready_cards} ready`}
                tone="warm"
              />
              {canTenant(role, 'reports.money_totals') &&
              data.counters.balance_due_minor !== null ? (
                <StatTile
                  label="Balance due"
                  value={formatMoney(data.counters.balance_due_minor, currency)}
                  sublabel="on open cards"
                  tone="sage"
                />
              ) : null}
            </div>
          </section>

          {isEmpty && canTenant(role, 'settings.edit') ? (
            <EmptyState
              title="No bookings or cards yet"
              description="Load sample records to explore Today, Bookings, Customers, and Cards, or create your first appointment."
              action={
                <PillButton
                  variant="orange"
                  withArrow
                  disabled={sampleLoading}
                  onClick={handleLoadSample}
                >
                  {sampleLoading ? 'Loading sample data...' : 'Load sample data'}
                </PillButton>
              }
            />
          ) : null}

          <SparkleDivider label="Daily Action Queues" />

          <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Today's schedule (Ref 1 ListCards) */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                  Today&apos;s schedule
                </h2>
                <Link
                  href={links.appointments}
                  className="rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
                >
                  View all
                </Link>
              </div>
              {data.today_schedule.length === 0 ? (
                <SurfaceCard>
                  <p className="text-sm text-[var(--cd-text-muted)]">No appointments today.</p>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-3">
                  {data.today_schedule.map((row) => {
                    const waAction = getAppointmentWhatsAppAction(row.status);
                    return (
                      <ListCard
                        key={row.id}
                        leading={<Avatar name={row.customer_name} tone="mint" />}
                        title={row.customer_name}
                        subtitle={row.service}
                        metric={formatTimeInZone(row.starts_at, tz)}
                        metricSublabel={row.status}
                        action={
                          waAction && canWhatsApp ? (
                            <PillButton
                              variant="orange"
                              className="min-h-[40px] px-3.5 py-1.5 text-xs"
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
                              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{waAction.label}</span>
                            </PillButton>
                          ) : null
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tomorrow's reminders */}
            <div className="flex flex-col gap-3">
              <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                Tomorrow&apos;s reminders
              </h2>
              {data.tomorrow_reminders.length === 0 ? (
                <SurfaceCard>
                  <p className="text-sm text-[var(--cd-text-muted)]">
                    No appointments scheduled for tomorrow.
                  </p>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-3">
                  {data.tomorrow_reminders.map((row) => (
                    <ListCard
                      key={row.id}
                      leading={<Avatar name={row.customer_name} tone="peach" />}
                      title={row.customer_name}
                      subtitle={row.service}
                      metric={formatTimeInZone(row.starts_at, tz)}
                      metricSublabel="Tomorrow"
                      action={
                        row.reminder_opened_at ? (
                          <StatusPill tone="green">Reminder opened</StatusPill>
                        ) : canWhatsApp ? (
                          <PillButton
                            variant="orange"
                            className="min-h-[40px] px-3.5 py-1.5 text-xs"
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
                            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Remind</span>
                          </PillButton>
                        ) : null
                      }
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Ready cards */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                  {readyLabel}
                </h2>
                <Link
                  href={links.cards}
                  className="rounded-full bg-[var(--cd-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
                >
                  {formatCount(data.counters.open_cards, 'open card', 'open cards')}
                </Link>
              </div>
              {data.ready_for_pickup.length === 0 ? (
                <SurfaceCard>
                  <p className="text-sm text-[var(--cd-text-muted)]">No cards waiting for pickup.</p>
                </SurfaceCard>
              ) : (
                <div className="flex flex-col gap-3">
                  {data.ready_for_pickup.map((card) => (
                    <ListCard
                      key={card.id}
                      leading={<Avatar name={card.customer_name} tone="mint" />}
                      title={
                        <Link href={`${links.cards}/${card.id}`} className="hover:underline">
                          <span className="font-mono text-xs text-[var(--cd-accent-text)]">
                            {card.number}
                          </span>{' '}
                          {card.customer_name}
                        </Link>
                      }
                      subtitle={card.item}
                      metric={formatMoney(card.balance_minor, currency)}
                      metricSublabel="Balance due"
                      action={
                        card.notify_opened_at ? (
                          <StatusPill tone="green">Message opened</StatusPill>
                        ) : canWhatsApp ? (
                          <PillButton
                            variant="orange"
                            className="min-h-[40px] px-3.5 py-1.5 text-xs"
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
                            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Notify</span>
                          </PillButton>
                        ) : null
                      }
                    />
                  ))}
                </div>
              )}
            </div>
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
