'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
import { ConfirmDialog } from '../../../components/confirm-dialog';
import { MasterShell } from '../../../components/master-shell';
import { formatMasterMoney, minorToInput, parseMoneyToMinor } from '../../../lib/admin-api';
import { useMasterAuth } from '../../../lib/master-auth-context';

interface InvoiceRow {
  id: string;
  number: string;
  tenant_name: string;
  total_minor: number;
  currency: string;
  status: string;
}

const INV_TONES: Record<string, PillTone> = {
  paid: 'green',
  issued: 'blue',
  refunded: 'amber',
  void: 'grey',
};

export default function FinanceRefundsPage() {
  const { me, authedFetch } = useMasterAuth();
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [target, setTarget] = useState<InvoiceRow | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    setError(null);
    try {
      const res = await authedFetch<{ items: InvoiceRow[] }>('/admin/v1/invoices?limit=100');
      setInvoices(res.items.filter((i) => i.status === 'paid' || i.status === 'refunded'));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load refundable invoices');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <MasterShell title="Refunds">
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

      <SurfaceCard className="p-0">
        <div
          tabIndex={0}
          role="region"
          aria-label="Refundable invoices table"
          className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
        >
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-bg)] text-[var(--cd-text-muted)]">
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-[var(--cd-text-muted)]">
                    No paid or refunded invoices found.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                    <td className="px-4 py-3 font-mono font-medium">{inv.number}</td>
                    <td className="px-4 py-3">{inv.tenant_name}</td>
                    <td className="px-4 py-3 font-mono">
                      {formatMasterMoney(inv.total_minor, inv.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={INV_TONES[inv.status] ?? 'grey'}>{inv.status}</StatusPill>
                    </td>
                    <td className="px-4 py-3">
                      {inv.status === 'paid' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setTarget(inv);
                            setAmount(minorToInput(inv.total_minor, inv.currency));
                            setReason('');
                          }}
                          className="min-h-[34px] rounded border border-[var(--cd-border)] px-3 text-xs font-medium hover:bg-[var(--cd-surface-muted)]"
                        >
                          Process refund
                        </button>
                      ) : (
                        <span className="text-[var(--cd-text-muted)]">Completed</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      {target ? (
        <ConfirmDialog
          open
          title={`Refund ${target.number}?`}
          description={`Issue a refund for ${target.tenant_name} (max ${formatMasterMoney(target.total_minor, target.currency)}).`}
          confirmLabel="Confirm refund"
          variant="danger"
          loading={busy}
          disabled={
            !reason.trim() ||
            (() => {
              const parsed = parseMoneyToMinor(amount, target.currency);
              return parsed === null || parsed <= 0 || parsed > target.total_minor;
            })()
          }
          onConfirm={async () => {
            const amountMinor = parseMoneyToMinor(amount, target.currency);
            const cleanReason = reason.trim();
            if (amountMinor === null || amountMinor <= 0 || !cleanReason) return;
            setBusy(true);
            setError(null);
            try {
              await authedFetch(`/admin/v1/invoices/${target.id}/refund`, {
                method: 'POST',
                body: { amount_minor: amountMinor, reason: cleanReason },
              });
              setMessage(
                `Refunded ${formatMasterMoney(amountMinor, target.currency)} on ${target.number}.`,
              );
              setTarget(null);
              await load();
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : 'Refund failed');
            } finally {
              setBusy(false);
            }
          }}
          onClose={() => setTarget(null)}
        >
          <div className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="fin-refund-amt"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Refund amount ({target.currency})
              </label>
              <input
                id="fin-refund-amt"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="fin-refund-reason"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Reason (required)
              </label>
              <input
                id="fin-refund-reason"
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for refund"
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
          </div>
        </ConfirmDialog>
      ) : null}
    </MasterShell>
  );
}
