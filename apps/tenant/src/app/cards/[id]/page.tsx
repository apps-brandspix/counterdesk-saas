'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { MessageSquare, Minus, Plus } from 'lucide-react';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../../components/ui/app-shell';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  LoadingRows,
  ModalDialog,
  StatTile,
  StatusPill,
  SurfaceCard,
} from '../../../components/ui/primitives';
import { WhatsAppComposerModal } from '../../../components/ui/whatsapp-composer';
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
    try {
      const res = await authedFetch<CardDetail>(`/api/v1/cards/${params.id}`);
      setCard(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Service card not found');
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
          className="text-sm font-medium text-[var(--cd-text-muted)]"
        >
          Back to cards
        </Link>
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void load()} />
        </div>
      ) : null}

      {loading || !card ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Status stepper */}
          <SurfaceCard>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-medium uppercase tracking-wide text-[var(--cd-text-muted)]">
                Status
              </h2>
              {card.overdue ? <StatusPill tone="red">Overdue</StatusPill> : null}
            </div>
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
                    className={`min-h-[44px] rounded-md border px-3 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[var(--cd-accent)] bg-[var(--cd-accent)] text-white'
                        : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </SurfaceCard>

          {/* Money tiles */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile label="Total" value={formatMoney(card.amount_minor, currency)} />
            <StatTile label="Advance paid" value={formatMoney(card.advance_minor, currency)} />
            <StatTile label="Balance" value={formatMoney(card.balance_minor, currency)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard className="flex flex-col gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">Job details</h2>
                <p className="mt-1 text-sm text-[var(--cd-text)]">{card.item}</p>
                {card.issue ? (
                  <p className="mt-1 text-xs text-[var(--cd-text-muted)]">{card.issue}</p>
                ) : null}
              </div>

              {preset?.has_visits && card.visits_total !== null ? (
                <div className="flex items-center justify-between border-t border-[var(--cd-border)] pt-3">
                  <div>
                    <p className="text-xs text-[var(--cd-text-muted)]">Visits</p>
                    <p className="font-mono text-base font-semibold">
                      {card.visits_used} / {card.visits_total}
                    </p>
                  </div>
                  {canTenant(me.role, 'cards.adjust_visits') ? (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        aria-label="Decrease visits"
                        disabled={card.visits_used <= 0}
                        onClick={() => void handleVisitDelta(-1)}
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="secondary"
                        aria-label="Increase visits"
                        disabled={card.visits_used >= card.visits_total}
                        onClick={() => void handleVisitDelta(1)}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2 border-t border-[var(--cd-border)] pt-3">
                {canTenant(me.role, 'cards.record_payment') ? (
                  <Button variant="primary" onClick={() => setPayOpen(true)}>
                    Add payment
                  </Button>
                ) : null}
                {canTenant(me.role, 'messages.open_whatsapp') ? (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setTemplateKey('status');
                        setComposerOpen(true);
                      }}
                    >
                      <MessageSquare className="h-4 w-4" />
                      Status update
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setTemplateKey('thanks');
                        setComposerOpen(true);
                      }}
                    >
                      Thank you
                    </Button>
                  </>
                ) : null}
                {canTenant(me.role, 'cards.delete') ? (
                  <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                    Delete card
                  </Button>
                ) : null}
              </div>

              {canTenant(me.role, 'cards.add_note') ? (
                <form
                  onSubmit={handleAddNote}
                  className="flex gap-2 border-t border-[var(--cd-border)] pt-3"
                >
                  <input
                    placeholder="Add internal note..."
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    className="min-h-[44px] flex-1 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                  />
                  <Button type="submit" variant="secondary">
                    Add note
                  </Button>
                </form>
              ) : null}
            </SurfaceCard>

            {/* Payments + Events Timeline */}
            <SurfaceCard className="flex flex-col gap-4">
              <div>
                <h2 className="mb-2 text-sm font-semibold text-[var(--cd-text)]">
                  Payment history ({card.payments.length})
                </h2>
                {card.payments.length === 0 ? (
                  <p className="text-xs text-[var(--cd-text-muted)]">No payments recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-[var(--cd-border)]">
                    {card.payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between py-2 text-xs">
                        <div>
                          <span className="font-medium uppercase">{p.method}</span>
                          {p.is_advance ? ' (advance)' : ''} · {p.received_by_name}
                        </div>
                        <span className="font-mono font-semibold">
                          {formatMoney(p.amount_minor, currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-[var(--cd-border)] pt-3">
                <h2 className="mb-2 text-sm font-semibold text-[var(--cd-text)]">
                  Activity timeline
                </h2>
                <ul className="divide-y divide-[var(--cd-border)]">
                  {card.events.map((ev) => (
                    <li key={ev.id} className="py-2 text-xs text-[var(--cd-text-muted)]">
                      <span className="font-medium text-[var(--cd-text)]">{ev.by_user_name}</span>{' '}
                      · {ev.type.replace('_', ' ')}
                      {ev.from_value || ev.to_value
                        ? `: ${ev.from_value ?? 'none'} -> ${ev.to_value ?? ''}`
                        : ''}
                      {ev.amount_minor ? `: ${formatMoney(ev.amount_minor, currency)}` : ''}
                      {ev.note ? ` — ${ev.note}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            </SurfaceCard>
          </div>
        </div>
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
