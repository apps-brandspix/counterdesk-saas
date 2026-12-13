'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
import { MasterShell } from '../../../components/master-shell';
import { formatMasterMoney } from '../../../lib/admin-api';
import { useMasterAuth } from '../../../lib/master-auth-context';

interface WebhookRow {
  id: string;
  provider: string;
  external_event_id: string;
  event_type: string;
  status: string;
  last_error: string | null;
}

interface PaidInvoice {
  id: string;
  number: string;
  tenant_name: string;
  total_minor: number;
  currency: string;
  status: string;
}

const WH_TONE: Record<string, PillTone> = {
  processed: 'green',
  failed: 'red',
  pending: 'amber',
};

export default function FinancePaymentsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [paidInvoices, setPaidInvoices] = useState<PaidInvoice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    setError(null);
    try {
      const [whRes, invRes] = await Promise.all([
        authedFetch<{ items: WebhookRow[] }>('/admin/v1/webhooks'),
        authedFetch<{ items: PaidInvoice[] }>('/admin/v1/invoices?limit=50'),
      ]);
      setWebhooks(whRes.items);
      setPaidInvoices(invRes.items.filter((i) => i.status === 'paid'));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load payment records');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReplay = async (id: string) => {
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/admin/v1/webhooks/${id}/replay`, { method: 'POST' });
      setMessage('Webhook event queued for replay.');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to replay webhook');
    }
  };

  return (
    <MasterShell title="Payments & gateway webhooks">
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="mb-4 rounded-md border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-3 text-sm text-[var(--cd-status-green-fg)]"
        >
          {message}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <SurfaceCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">
            Settled payments ({paidInvoices.length})
          </h2>
          {paidInvoices.length === 0 ? (
            <p className="text-sm text-[var(--cd-text-muted)]">No paid settlements recorded yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--cd-border)] text-xs">
              {paidInvoices.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-mono font-medium text-[var(--cd-text)]">{inv.number}</p>
                    <p className="text-[var(--cd-text-muted)]">{inv.tenant_name}</p>
                  </div>
                  <span className="font-mono font-semibold text-[var(--cd-text)]">
                    {formatMasterMoney(inv.total_minor, inv.currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SurfaceCard>

        <SurfaceCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">
            Gateway webhook deliveries ({webhooks.length})
          </h2>
          {webhooks.length === 0 ? (
            <p className="text-sm text-[var(--cd-text-muted)]">No webhook deliveries logged yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--cd-border)] text-xs">
              {webhooks.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-mono font-medium">
                      {w.provider} · {w.event_type}
                    </p>
                    <p className="truncate text-[var(--cd-text-muted)]">
                      {w.external_event_id}
                      {w.last_error ? ` — ${w.last_error}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusPill tone={WH_TONE[w.status] ?? 'grey'}>{w.status}</StatusPill>
                    {w.status === 'failed' ? (
                      <button
                        type="button"
                        onClick={() => void handleReplay(w.id)}
                        className="min-h-[34px] rounded border border-[var(--cd-border)] px-2.5 text-xs font-medium hover:bg-[var(--cd-surface-muted)]"
                      >
                        Replay
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SurfaceCard>
      </div>
    </MasterShell>
  );
}
