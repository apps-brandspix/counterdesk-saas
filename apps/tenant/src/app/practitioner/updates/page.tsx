'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CARD_STATUS_KEYS, type CardStatusKey } from '@counterdesk/contracts/domain';
import { SegmentedProgress } from '@counterdesk/ui';
import { AppShell } from '../../../components/ui/app-shell';
import {
  Button,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  StatusPill,
  SurfaceCard,
  type PillTone,
} from '../../../components/ui/primitives';
import { useAuth } from '../../../lib/auth-context';
import { formatDateInZone } from '../../../lib/format';
import { getWorkspaceLinks } from '../../../lib/role-routing';

interface WorkCard {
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

const CARD_TONES: Record<CardStatusKey, PillTone> = {
  new: 'blue',
  working: 'amber',
  waiting: 'red',
  ready: 'green',
  closed: 'grey',
};

export default function PractitionerWorkUpdatesPage() {
  const { me, authedFetch } = useAuth();
  const [cards, setCards] = useState<WorkCard[]>([]);
  const [filter, setFilter] = useState<'active' | CardStatusKey | 'all'>('active');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadCards = useCallback(async () => {
    if (!me) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch<{ items: WorkCard[] }>('/api/v1/cards?limit=40');
      setCards(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load assigned work');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  const handleStatusUpdate = async (cardId: string, nextStatus: CardStatusKey) => {
    setBusyCardId(cardId);
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/api/v1/cards/${cardId}/status`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: { status: nextStatus },
      });
      setMessage('Status updated.');
      await loadCards();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update status');
    } finally {
      setBusyCardId(null);
    }
  };

  const handleAddWorkNote = async (cardId: string, e: React.FormEvent) => {
    e.preventDefault();
    const note = (noteDrafts[cardId] ?? '').trim();
    if (!note) {
      return;
    }
    setBusyCardId(cardId);
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/api/v1/cards/${cardId}/notes`, {
        method: 'POST',
        body: { note },
      });
      setNoteDrafts((prev) => ({ ...prev, [cardId]: '' }));
      setMessage('Work note added.');
      await loadCards();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add note');
    } finally {
      setBusyCardId(null);
    }
  };

  if (!me) {
    return null;
  }

  const links = getWorkspaceLinks(me.role);
  const tz = me.active_tenant?.timezone ?? 'UTC';
  const statusLabels = new Map((me.preset?.card_statuses ?? []).map((s) => [s.key, s.label]));
  const filteredCards = cards.filter((c) => {
    if (filter === 'all') return true;
    if (filter === 'active') return c.status !== 'closed';
    return c.status === filter;
  });

  return (
    <AppShell
      title="Work updates"
      primaryAction={
        <Link href={links.cards} className="text-sm font-medium text-[var(--cd-text-muted)]">
          All my cards
        </Link>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-1.5">
          {(['active', ...CARD_STATUS_KEYS, 'all'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[38px] rounded-full border px-3.5 text-xs font-medium ${
                filter === key
                  ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]'
                  : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
              }`}
            >
              {key === 'active'
                ? 'Active queue'
                : key === 'all'
                  ? 'All'
                  : statusLabels.get(key) ?? key}
            </button>
          ))}
        </div>

        {error ? <ErrorBanner message={error} onRetry={() => void loadCards()} /> : null}
        {message ? (
          <div
            role="status"
            className="rounded-lg border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-2.5 text-sm text-[var(--cd-status-green-fg)]"
          >
            {message}
          </div>
        ) : null}

        {loading ? (
          <LoadingRows count={4} />
        ) : filteredCards.length === 0 ? (
          <EmptyState
            title="No matching cards"
            description="Assigned service cards appear here so you can log work progress and status transitions."
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filteredCards.map((card) => {
              const stepIdx = CARD_STATUS_KEYS.indexOf(card.status);
              const isBusy = busyCardId === card.id;
              return (
                <SurfaceCard key={card.id} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`${links.cards}/${card.id}`}
                        className="text-sm font-semibold text-[var(--cd-text)] hover:underline"
                      >
                        <span className="font-mono text-xs text-[var(--cd-text-muted)]">
                          {card.number}
                        </span>{' '}
                        · {card.item}
                      </Link>
                      <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
                        {card.customer_name}
                        {card.due_on ? ` · Due ${formatDateInZone(card.due_on, tz)}` : ''}
                        {card.overdue ? ' · Overdue' : ''}
                      </p>
                    </div>
                    <StatusPill tone={CARD_TONES[card.status]}>
                      {statusLabels.get(card.status) ?? card.status}
                    </StatusPill>
                  </div>

                  <SegmentedProgress
                    currentStep={stepIdx + 1}
                    totalSteps={CARD_STATUS_KEYS.length}
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {CARD_STATUS_KEYS.map((key) => {
                      const active = card.status === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={isBusy || active}
                          onClick={() => void handleStatusUpdate(card.id, key)}
                          className={`min-h-[38px] rounded-md border px-3 text-xs font-medium disabled:opacity-60 ${
                            active
                              ? 'border-[var(--cd-accent)] bg-[var(--cd-accent)] text-[var(--cd-accent-fg)]'
                              : 'border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text)] hover:border-[var(--cd-border-strong)]'
                          }`}
                        >
                          {statusLabels.get(key) ?? key}
                        </button>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={(e) => void handleAddWorkNote(card.id, e)}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      value={noteDrafts[card.id] ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [card.id]: e.target.value }))
                      }
                      aria-label={`Work note for ${card.number}`}
                      placeholder="Log diagnostic or repair progress note..."
                      className="min-h-[40px] flex-1 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm text-[var(--cd-text)] focus:border-[var(--cd-accent)] focus:outline-none"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={isBusy || !(noteDrafts[card.id] ?? '').trim()}
                      className="min-h-[40px] px-3 text-xs"
                    >
                      Save note
                    </Button>
                  </form>
                </SurfaceCard>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
