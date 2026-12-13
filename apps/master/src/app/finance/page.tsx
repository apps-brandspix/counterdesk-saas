'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgePercent, FileText, RotateCcw, Wallet } from 'lucide-react';
import { StatTile, StatusPill, SurfaceCard, type PillTone } from '@counterdesk/ui';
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
            Manage invoices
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
        <p className="text-sm text-[var(--cd-text-muted)]">Loading financial telemetry...</p>
      ) : (
        <div className="flex flex-col gap-6">
          <SurfaceCard className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-[var(--cd-text)]">
                  {me.platform_user.name} · Finance Operations
                </p>
                <StatusPill tone="green">Billing, Invoices, Refunds &amp; Coupons</StatusPill>
              </div>
              <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                Manage platform subscriptions, GST invoices, payment gateway webhooks, refunds, and
                discount coupons.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={links.payments}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
              >
                <Wallet className="h-3.5 w-3.5" />
                Payments
              </Link>
              <Link
                href={links.refunds}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Refunds
              </Link>
              <Link
                href={links.coupons}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--cd-border)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
              >
                <BadgePercent className="h-3.5 w-3.5" />
                Coupons
              </Link>
            </div>
          </SurfaceCard>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label="Monthly Recurring Revenue"
              value={formatMasterMoney(overview.metrics.mrr_minor)}
              sublabel={`${subs.length} tracked subscriptions`}
            />
            <StatTile
              label="Paid invoices total"
              value={formatMasterMoney(paidMinor)}
              sublabel={`${invoices.length} invoices loaded`}
            />
            <StatTile
              label="Failed payments"
              value={overview.metrics.failed_payments}
              sublabel={`${overview.metrics.past_due_tenants} past-due accounts`}
            />
            <StatTile
              label="Refunds & coupons"
              value={`${refundedCount} / ${activeCouponsCount}`}
              sublabel="Refunded invoices / active coupons"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">Recent invoices</h2>
                <Link
                  href={links.invoices}
                  className="text-xs font-medium text-[var(--cd-accent-text)] underline"
                >
                  Open invoice ledger
                </Link>
              </div>
              {invoices.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No invoices issued yet.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {invoices.slice(0, 6).map((inv) => (
                    <li key={inv.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono font-medium text-[var(--cd-text)]">{inv.number}</p>
                        <p className="truncate text-[var(--cd-text-muted)]">{inv.tenant_name}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-medium">
                          {formatMasterMoney(inv.total_minor, inv.currency)}
                        </span>
                        <StatusPill tone={INV_TONES[inv.status] ?? 'grey'}>{inv.status}</StatusPill>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            <SurfaceCard>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--cd-text)]">
                  Subscriptions ledger
                </h2>
                <Link
                  href={links.subscriptions}
                  className="text-xs font-medium text-[var(--cd-accent-text)] underline"
                >
                  Manage subscriptions
                </Link>
              </div>
              {subs.length === 0 ? (
                <p className="text-sm text-[var(--cd-text-muted)]">No subscriptions found.</p>
              ) : (
                <ul className="divide-y divide-[var(--cd-border)]">
                  {subs.slice(0, 6).map((s) => (
                    <li key={s.id} className="flex items-center justify-between py-2.5 text-xs">
                      <span className="truncate font-medium text-[var(--cd-text)]">
                        {s.tenant_name} · {s.plan_name}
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
              )}
            </SurfaceCard>
          </div>
        </div>
      )}
    </MasterShell>
  );
}
