'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgePercent, FileText, RotateCcw, Wallet } from 'lucide-react';
import { StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { formatMasterMoney } from '../../lib/admin-api';
import { useMasterAuth } from '../../lib/master-auth-context';
import { getMasterWorkspaceLinks } from '../../lib/master-routing';

interface OverviewMetrics {
  metrics: {
    mrr_minor: number;
    failed_payments: number;
    active_tenants: number;
    past_due_tenants: number;
  };
}

interface InvoiceRow {
  id: string;
  number: string;
  tenant_name: string;
  total_minor: number;
  currency: string;
  status: string;
}

interface SubRow {
  id: string;
  tenant_name: string;
  plan_name: string;
  billing_period: string;
  status: string;
}

const INV_TONES: Record<string, PillTone> = {
  paid: 'green',
  issued: 'blue',
  refunded: 'amber',
  void: 'grey',
};

export default function FinanceOverviewPage() {
  const { me, authedFetch } = useMasterAuth();
  const [overview, setOverview] = useState<OverviewMetrics | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [subs, setSubs] = useState<SubRow[]>([]);
  const [activeCouponsCount, setActiveCouponsCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me || me.platform_user.role !== 'finance') {
      return;
    }
    setError(null);
    void Promise.all([
      authedFetch<OverviewMetrics>('/admin/v1/overview?range=30d'),
      authedFetch<{ items: InvoiceRow[] }>('/admin/v1/invoices?limit=50'),
      authedFetch<{ items: SubRow[] }>('/admin/v1/subscriptions?limit=50'),
      authedFetch<{ items: Array<{ active: boolean }> }>('/admin/v1/coupons'),
    ])
      .then(([ov, inv, subRes, couponRes]) => {
        setOverview(ov);
        setInvoices(inv.items);
        setSubs(subRes.items);
        setActiveCouponsCount(couponRes.items.filter((c) => c.active).length);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load finance overview');
      });
  }, [me, authedFetch]);

  if (!me) {
    return null;
  }

  const links = getMasterWorkspaceLinks(me.platform_user.role);
  const paidMinor = invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + i.total_minor, 0);
  const refundedCount = invoices.filter((i) => i.status === 'refunded').length;

  return (
    <MasterShell
      title="Finance overview"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={links.invoices}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-white hover:bg-[var(--cd-accent-hover)]"
          >
            <FileText className="h-4 w-4" />
            Issue offline invoice
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {!overview ? (
        <p className="text-sm text-[var(--cd-text-muted)]">Loading financial ledger...</p>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Accounting Treasury Ledger Strip */}
          <div className="grid divide-y divide-[var(--cd-border)] rounded-[8px] border border-[var(--cd-border)] bg-[var(--cd-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cd-text-muted)]">
                Monthly Recurring Revenue
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--cd-text)]">
                {formatMasterMoney(overview.metrics.mrr_minor)}
              </p>
              <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
                {subs.length} active/trial subs
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cd-text-muted)]">
                Settled Invoices
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--cd-accent-text)]">
                {formatMasterMoney(paidMinor)}
              </p>
              <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
                {invoices.length} invoices recorded
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cd-text-muted)]">
                Failed / Past Due
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--cd-text)]">
                {overview.metrics.failed_payments}
              </p>
              <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
                {overview.metrics.past_due_tenants} past-due tenants
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cd-text-muted)]">
                Refunds &amp; Coupons
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--cd-text)]">
                {refundedCount} / {activeCouponsCount}
              </p>
              <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">
                Refunds issued / live coupons
              </p>
            </div>
          </div>

          {/* Dense Accounting Invoices Table */}
          <SurfaceCard className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cd-border)] px-4 py-3">
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                Recent platform invoices ledger
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Link
                  href={links.payments}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded border border-[var(--cd-border)] px-2.5 font-medium hover:border-[var(--cd-accent)]"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Payments
                </Link>
                <Link
                  href={links.refunds}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded border border-[var(--cd-border)] px-2.5 font-medium hover:border-[var(--cd-accent)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Refunds
                </Link>
                <Link
                  href={links.coupons}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded border border-[var(--cd-border)] px-2.5 font-medium hover:border-[var(--cd-accent)]"
                >
                  <BadgePercent className="h-3.5 w-3.5" />
                  Coupons
                </Link>
              </div>
            </div>
            {invoices.length === 0 ? (
              <p className="p-4 text-sm text-[var(--cd-text-muted)]">No invoices issued yet.</p>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Recent platform invoices"
                className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
              >
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]">
                      <th className="px-4 py-2.5">Invoice #</th>
                      <th className="px-4 py-2.5">Business</th>
                      <th className="px-4 py-2.5">Total</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.slice(0, 8).map((inv) => (
                      <tr
                        key={inv.id}
                        className="border-b border-[var(--cd-border)] last:border-b-0"
                      >
                        <td className="px-4 py-2.5 font-mono font-medium">{inv.number}</td>
                        <td className="px-4 py-2.5">{inv.tenant_name}</td>
                        <td className="px-4 py-2.5 font-mono">
                          {formatMasterMoney(inv.total_minor, inv.currency)}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusPill tone={INV_TONES[inv.status] ?? 'grey'}>{inv.status}</StatusPill>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>

          {/* Subscriptions Ledger */}
          <SurfaceCard>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                Subscription statuses
              </h2>
              <Link
                href={links.subscriptions}
                className="text-xs font-medium text-[var(--cd-accent-text)] underline"
              >
                Manage subscriptions
              </Link>
            </div>
            <ul className="divide-y divide-[var(--cd-border)] text-xs">
              {subs.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2.5">
                  <span className="font-medium text-[var(--cd-text)]">
                    {s.tenant_name} · {s.plan_name} ({s.billing_period})
                  </span>
                  <StatusPill
                    tone={
                      s.status === 'active'
                        ? 'green'
                        : s.status === 'trial'
                          ? 'blue'
                          : s.status === 'past_due'
                            ? 'amber'
                            : 'red'
                    }
                  >
                    {s.status}
                  </StatusPill>
                </li>
              ))}
            </ul>
          </SurfaceCard>
        </div>
      )}
    </MasterShell>
  );
}
