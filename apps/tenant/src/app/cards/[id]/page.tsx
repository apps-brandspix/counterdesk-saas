'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, MessageSquare, Minus, Plus } from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../../components/ui/app-shell';
import {
  Avatar,
  Button,
  ConfirmDialog,
  ErrorBanner,
  ForbiddenState,
  Input,
  LoadingRows,
  ModalDialog,
  SegmentedProgress,
  SplitSpecPanel,
  StatusPill,
  SurfaceCard,
} from '../../../components/ui/primitives';
import { WhatsAppComposerModal } from '../../../components/ui/whatsapp-composer';
import { ApiClientError, getFriendlyTenantErrorMessage } from '../../../lib/api';
import { useAuth } from '../../../lib/auth-context';
import { getWorkspaceLinks } from '../../../lib/role-routing';
import { formatMoney, parseMoneyToMinor } from '../../../lib/format';

interface CardDetail {
  id: string;
  number: string;
  customer_name: string;
  customer_phone_e164: string;
  item: string;
  issue: string | null;
  amount_minor: number;
  advance_minor: number;
  balance_minor: number;
  status: CardStatusKey;
  overdue: boolean;
  visits_total: number | null;
  visits_used: number;
  warranty_days: number | null;
  notes: string | null;
  version: number;
  payments: Array<{
    id: string;
    amount_minor: number;
    method: string;
    reference: string | null;
    note: string | null;
    is_advance: boolean;
    received_by_name: string;
    received_at: string;
  }>;
  events: Array<{
    id: string;
    type: string;
    from_value: string | null;
    to_value: string | null;
    amount_minor: number | null;
    note: string | null;
    by_user_name: string;
    created_at: string;
  }>;
}

export default function CardDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { me, authedFetch } = useAuth();
  const [card, setCard] = useState<CardDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [payOpen, setPayOpen] = useState(false);
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'upi' | 'card' | 'bank'>('cash');
  const [payNote, setPayNote] = useState('');

  const [noteInput, setNoteInput] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [templateKey, setTemplateKey] = useState<'status' | 'thanks'>('status');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const statusKeyRef = useRef<{ status: CardStatusKey; key: string } | null>(null);
  const visitKeyRef = useRef<{ delta: number; key: string } | null>(null);
  const payKeyRef = useRef<string>(crypto.randomUUID());

  const load = useCallback(async () => {
    if (!me || !params.id) {
      return;
    }
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const res = await authedFetch<CardDetail>(`/api/v1/cards/${params.id}`);
      setCard(res);
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.status === 403) {
        setForbidden(true);
      } else {
        setError(getFriendlyTenantErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  }, [me, params.id, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStatusChange = async (nextStatus: CardStatusKey) => {
    if (!card) {
      return;
    }
    if (!statusKeyRef.current || statusKeyRef.current.status !== nextStatus) {
      statusKeyRef.current = { status: nextStatus, key: crypto.randomUUID() };
    }
    try {
      await authedFetch(`/api/v1/cards/${card.id}/status`, {
        method: 'POST',
        idempotencyKey: statusKeyRef.current.key,
        body: { status: nextStatus },
      });
      statusKeyRef.current = null;
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleVisitDelta = async (delta: number) => {
    if (!card) {
      return;
    }
    if (!visitKeyRef.current || visitKeyRef.current.delta !== delta) {
      visitKeyRef.current = { delta, key: crypto.randomUUID() };
    }
    try {
      await authedFetch(`/api/v1/cards/${card.id}/visits`, {
        method: 'POST',
        idempotencyKey: visitKeyRef.current.key,
        body: { delta },
      });
      visitKeyRef.current = null;
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not adjust visits');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!card) {
      return;
    }
    const amountMinor = parseMoneyToMinor(payAmountRupees, currency);
    if (amountMinor === null || amountMinor <= 0) {
      setError('Enter a valid positive payment amount with up to 2 decimal places.');
      return;
    }
    try {
      await authedFetch(`/api/v1/cards/${card.id}/payments`, {
        method: 'POST',
        idempotencyKey: payKeyRef.current,
        body: {
          amount_minor: amountMinor,
          method: payMethod,
          note: payNote || undefined,
        },
      });
      payKeyRef.current = crypto.randomUUID();
      setPayOpen(false);
      setPayAmountRupees('');
      setPayNote('');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!card || !noteInput.trim()) {
      return;
    }
    try {
      await authedFetch(`/api/v1/cards/${card.id}/notes`, {
        method: 'POST',
        body: { note: noteInput },
      });
      setNoteInput('');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add note');
    }
  };

  const handleDelete = async () => {
    if (!card) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await authedFetch(`/api/v1/cards/${card.id}`, { method: 'DELETE' });
      router.replace(me ? getWorkspaceLinks(me.role).cards : '/cards');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete card');
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  if (!me) {
    return null;
  }

  const preset = me.preset;
  const currency = me.active_tenant?.currency ?? 'INR';
  const statuses = preset?.card_statuses ?? [
    { key: 'new' as const, label: 'New' },
    { key: 'working' as const, label: 'Working' },
    { key: 'waiting' as const, label: 'Waiting' },
    { key: 'ready' as const, label: 'Ready' },
    { key: 'closed' as const, label: 'Closed' },
  ];

  return (
    <AppShell
      title={card ? `${card.number} · ${card.customer_name}` : 'Card detail'}
      primaryAction={
        <Link
          href={getWorkspaceLinks(me.role).cards}
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-sm font-medium text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-surface-muted)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to cards
        </Link>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void load()} />
        </div>
      ) : null}

      {forbidden || !canTenant(me.role, 'cards.view') ? (
        <ForbiddenState
          message="Your current role does not have permission to view this service card."
          action={
            <Link
              href={getWorkspaceLinks(me.role).today}
              className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[var(--cd-accent)] px-5 text-sm font-semibold text-white"
            >
              Go to Today
            </Link>
          }
        />
      ) : loading || !card ? (
        <LoadingRows count={4} />
      ) : (
        <SplitSpecPanel
          spec={
            <SurfaceCard tone="dark" className="flex flex-col gap-5 p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={card.customer_name} />
                  <div className="min-w-0">
                    <span className="font-mono text-xs font-semibold text-[#6ee7b7]">
                      {card.number}
                    </span>
                    <h2 className="truncate font-[family-name:var(--cd-font-display)] text-lg font-bold text-white">
                      {card.customer_name}
                    </h2>
                  </div>
                </div>
                {card.overdue ? <StatusPill tone="red">Overdue</StatusPill> : null}
              </div>

              <div className="rounded-[var(--cd-radius-md)] border border-white/10 bg-white/5 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cd-rail-muted)]">
                  {preset?.item_label ?? 'Job details'}
                </p>
                <p className="mt-1 text-sm font-medium text-white">{card.item}</p>
                {card.issue ? (
                  <p className="mt-1 text-xs text-[var(--cd-rail-muted)]">{card.issue}</p>
                ) : null}
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-[var(--cd-radius-md)] border border-white/10 bg-white/5 p-3">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-[var(--cd-rail-muted)]">
                    Total
                  </p>
                  <p className="mt-0.5 truncate font-mono text-sm font-semibold text-white">
                    {formatMoney(card.amount_minor, currency)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-[var(--cd-rail-muted)]">
                    Advance
                  </p>
                  <p className="mt-0.5 truncate font-mono text-sm font-semibold text-white">
                    {formatMoney(card.advance_minor, currency)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide text-[var(--cd-rail-muted)]">
                    Balance
                  </p>
                  <p className="mt-0.5 truncate font-mono text-sm font-semibold text-[#6ee7b7]">
                    {formatMoney(card.balance_minor, currency)}
                  </p>
                </div>
              </div>

              {preset?.has_visits && card.visits_total !== null ? (
                <div className="flex items-center justify-between rounded-[var(--cd-radius-md)] border border-white/10 bg-white/5 px-3.5 py-2.5">
                  <div>
                    <p className="text-[11px] text-[var(--cd-rail-muted)]">Visits</p>
                    <p className="font-mono text-base font-semibold text-white">
                      {card.visits_used} / {card.visits_total}
                    </p>
                  </div>
                  {canTenant(me.role, 'cards.adjust_visits') ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Decrease visits"
                        disabled={card.visits_used <= 0}
                        onClick={() => void handleVisitDelta(-1)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-white hover:bg-white/10 disabled:opacity-40"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Increase visits"
                        disabled={card.visits_used >= card.visits_total}
                        onClick={() => void handleVisitDelta(1)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-white hover:bg-white/10 disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-col gap-2.5 border-t border-white/10 pt-4">
                {canTenant(me.role, 'cards.record_payment') ? (
                  <Button variant="primary" withArrow className="w-full justify-between" onClick={() => setPayOpen(true)}>
                    Add payment
                  </Button>
                ) : null}
                {canTenant(me.role, 'messages.open_whatsapp') ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTemplateKey('status');
                        setComposerOpen(true);
                      }}
                      className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-medium text-white transition-colors hover:bg-white/15"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Status update
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTemplateKey('thanks');
                        setComposerOpen(true);
                      }}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/15 bg-white/10 px-3 text-xs font-medium text-white transition-colors hover:bg-white/15"
                    >
                      Thank you
                    </button>
                  </div>
                ) : null}
                {canTenant(me.role, 'cards.delete') ? (
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(true)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-red-400/30 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/15"
                  >
                    Delete card
                  </button>
                ) : null}
              </div>
            </SurfaceCard>
          }
        >
          {/* Status stepper card */}
          <SurfaceCard className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                Workflow progress
              </h2>
              <span className="font-mono text-xs text-[var(--cd-text-muted)]">
                Step {CARD_STATUS_KEYS.indexOf(card.status) + 1} of {CARD_STATUS_KEYS.length}
              </span>
            </div>
            <SegmentedProgress
              currentStep={CARD_STATUS_KEYS.indexOf(card.status) + 1}
              totalSteps={CARD_STATUS_KEYS.length}
            />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {CARD_STATUS_KEYS.map((key) => {
                const label = statuses.find((s) => s.key === key)?.label ?? key;
                const active = card.status === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!canTenant(me.role, 'cards.change_status')}
                    onClick={() => void handleStatusChange(key)}
                    className={`min-h-[48px] rounded-full border px-3 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[var(--cd-accent)] bg-[var(--cd-accent)] text-white shadow-sm'
                        : 'border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text)] hover:border-[var(--cd-border-strong)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </SurfaceCard>

          {/* Payment history */}
          <SurfaceCard className="flex flex-col gap-3">
            <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
              Payment history ({card.payments.length})
            </h2>
            {card.payments.length === 0 ? (
              <p className="text-xs text-[var(--cd-text-muted)]">No payments recorded yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {card.payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold uppercase text-[var(--cd-text)]">{p.method}</span>
                      {p.is_advance ? ' (advance)' : ''} ·{' '}
                      <span className="text-[var(--cd-text-muted)]">{p.received_by_name}</span>
                    </div>
                    <span className="font-mono font-semibold text-[var(--cd-text)]">
                      {formatMoney(p.amount_minor, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>

          {/* Activity timeline + Internal notes */}
          <SurfaceCard className="flex flex-col gap-4">
            <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
              Activity timeline
            </h2>
            <ul className="divide-y divide-[var(--cd-border)]">
              {card.events.map((ev) => (
                <li key={ev.id} className="py-2.5 text-xs text-[var(--cd-text-muted)]">
                  <span className="font-semibold text-[var(--cd-text)]">{ev.by_user_name}</span>{' '}
                  · {ev.type.replace('_', ' ')}
                  {ev.from_value || ev.to_value
                    ? `: ${ev.from_value ?? 'none'} → ${ev.to_value ?? ''}`
                    : ''}
                  {ev.amount_minor ? `: ${formatMoney(ev.amount_minor, currency)}` : ''}
                  {ev.note ? ` — ${ev.note}` : ''}
                </li>
              ))}
            </ul>

            {canTenant(me.role, 'cards.add_note') ? (
              <form
                onSubmit={handleAddNote}
                className="flex flex-col gap-2 border-t border-[var(--cd-border)] pt-3 sm:flex-row"
              >
                <Input
                  placeholder="Add internal note..."
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  className="flex-1"
                />
                <Button type="submit" variant="secondary" className="shrink-0">
                  Add note
                </Button>
              </form>
            ) : null}
          </SurfaceCard>
        </SplitSpecPanel>
      )}

      <ModalDialog open={payOpen} title="Record payment" onClose={() => setPayOpen(false)}>
        <form onSubmit={handleRecordPayment} className="flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
              Amount ({currency})
            </label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={payAmountRupees}
              onChange={(e) => setPayAmountRupees(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
              Method
            </label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as 'cash' | 'upi' | 'card' | 'bank')}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="bank">Bank transfer</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
              Note (optional)
            </label>
            <input
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save payment
            </Button>
          </div>
        </form>
      </ModalDialog>

      {card ? (
        <ConfirmDialog
          open={deleteOpen}
          title={`Delete ${card.number}?`}
          description={`This will remove ${card.item} for ${card.customer_name} along with ${card.payments.length} payment record(s) and ${card.events.length} timeline event(s).`}
          confirmLabel="Delete card"
          loading={deleting}
          onConfirm={handleDelete}
          onClose={() => setDeleteOpen(false)}
        />
      ) : null}

      {card ? (
        <WhatsAppComposerModal
          open={composerOpen}
          onClose={() => setComposerOpen(false)}
          refType="service_card"
          refId={card.id}
          templateKey={templateKey}
          phoneE164={card.customer_phone_e164}
          onLogged={() => void load()}
        />
      ) : null}
    </AppShell>
  );
}
