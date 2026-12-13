'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { toCsv } from '@counterdesk/contracts/domain';
import { Button, Input, Select, StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
import { MasterShell } from '../../../components/master-shell';
import { formatMasterMoney, parseMoneyToMinor } from '../../../lib/admin-api';
import { useMasterAuth } from '../../../lib/master-auth-context';

interface InvoiceRow {
  id: string;
  number: string;
  tenant_name: string;
  total_minor: number;
  tax_minor?: number;
  currency: string;
  status: string;
  issued_at?: string;
}

interface TenantOption {
  id: string;
  name: string;
}

const INV_TONES: Record<string, PillTone> = {
  paid: 'green',
  issued: 'blue',
  refunded: 'amber',
  void: 'grey',
};

export default function FinanceInvoicesPage() {
  const { me, authedFetch } = useMasterAuth();
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [tenantId, setTenantId] = useState('');
  const [amountInput, setAmountInput] = useState('999');
  const [reference, setReference] = useState('');
  const [planName, setPlanName] = useState('Growth');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    setError(null);
    try {
      const [invRes, tenRes] = await Promise.all([
        authedFetch<{ items: InvoiceRow[] }>('/admin/v1/invoices?limit=100'),
        authedFetch<{ items: TenantOption[] }>('/admin/v1/tenants?limit=100'),
      ]);
      setInvoices(invRes.items);
      setTenants(tenRes.items);
      if (!tenantId && tenRes.items[0]) {
        setTenantId(tenRes.items[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load invoices');
    }
  }, [me, tenantId, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOfflineInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountMinor = parseMoneyToMinor(amountInput, 'INR');
    if (!tenantId || amountMinor === null || amountMinor <= 0 || reference.trim().length < 2) {
      setError('Provide a tenant, positive amount, and payment reference.');
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await authedFetch('/admin/v1/invoices/offline', {
        method: 'POST',
        body: {
          tenant_id: tenantId,
          amount_minor: amountMinor,
          reference: reference.trim(),
          plan_name: planName.trim() || undefined,
        },
      });
      setReference('');
      setMessage('Offline GST invoice recorded.');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to record offline invoice');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const csv = toCsv(
      ['Number', 'Business', 'AmountMinor', 'Currency', 'Status'],
      invoices.map((i) => [i.number, i.tenant_name, i.total_minor, i.currency, i.status]),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'platform-invoices.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <MasterShell
      title="Invoices"
      primaryAction={
        <Button type="button" variant="primary" withArrow onClick={handleExportCsv}>
          Export CSV
        </Button>
      }
    >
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

      <div className="flex flex-col gap-5">
        <SurfaceCard>
          <h2 className="mb-3 text-sm font-semibold text-[var(--cd-text)]">
            Record offline payment / GST invoice
          </h2>
          <form onSubmit={handleOfflineInvoice} className="grid gap-3 sm:grid-cols-4">
            <Select
              aria-label="Select business"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Input
              type="text"
              inputMode="decimal"
              required
              aria-label="Invoice amount in rupees"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="Amount (e.g. 999.00)"
              className="font-mono"
            />
            <Input
              required
              aria-label="Bank or UPI reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Bank / UPI reference"
            />
            <div className="flex gap-2">
              <Input
                aria-label="Plan label"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Plan"
                className="flex-1"
              />
              <Button type="submit" variant="primary" disabled={saving} className="shrink-0">
                {saving ? 'Saving...' : 'Issue'}
              </Button>
            </div>
          </form>
        </SurfaceCard>

        <SurfaceCard className="p-0">
          <div
            tabIndex={0}
            role="region"
            aria-label="Platform invoices ledger"
            className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-bg)] text-[var(--cd-text-muted)]">
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Business</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                    <td className="px-4 py-3 font-mono font-medium">{inv.number}</td>
                    <td className="px-4 py-3">{inv.tenant_name}</td>
                    <td className="px-4 py-3 font-mono">
                      {formatMasterMoney(inv.total_minor, inv.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={INV_TONES[inv.status] ?? 'grey'}>{inv.status}</StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      </div>
    </MasterShell>
  );
}
