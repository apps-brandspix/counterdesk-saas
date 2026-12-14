'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgePercent, FileText, RotateCcw, Wallet } from 'lucide-react';
import {
  ListCard,
  LoadingRows,
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
  type PillTone,
} from '@counterdesk/ui';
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
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full bg-[var(--cd-accent)] px-5 text-sm font-medium text-white hover:bg-[var(--cd-accent-hover)]"
          >
            <FileText className="h-4 w-4" />
            Issue offline invoice
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-4 rounded-[18px] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {!overview ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Ref 3 Burgundy + Blush Financial Treasury Header */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_0.85fr]">
            <SurfaceCard
              tone="dark"
              className="flex flex-col justify-between gap-5 bg-[radial-gradient(circle_at_top_right,rgba(243,217,214,0.22),transparent_55%)] p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <TiltedLabelTag tone="blush">Financial Treasury &amp; Collections</TiltedLabelTag>
                  <h2 className="mt-4 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-white sm:text-4xl">
                    MRR{' '}
                    <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#F3D9D6]">
                      {formatMasterMoney(overview.metrics.mrr_minor)}
                    </span>
                  </h2>
                  <p className="mt-1 text-xs text-white/75">
                    {overview.metrics.active_tenants} active paid subscriptions · {subs.length} total tracked
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Link
                    href={links.payments}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-white/12 px-4 font-semibold text-white hover:bg-white/20"
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    Payments
                  </Link>
                  <Link
                    href={links.refunds}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-white/12 px-4 font-semibold text-white hover:bg-white/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Refunds
                  </Link>
                  <Link
                    href={links.coupons}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#F3D9D6] px-4 font-bold text-[#5C0E1D]"
                  >
                    <BadgePercent className="h-3.5 w-3.5" />
                    Coupons
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-[22px] bg-white/12 p-4">
                  <p className="text-[11px] text-white/75">Settled invoices</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-white">
                    {formatMasterMoney(paidMinor)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#F3D9D6]">
                    {invoices.length} invoices recorded
                  </p>
                </div>
                <div className="rounded-[22px] bg-[#F3D9D6] p-4 text-[#5C0E1D]">
                  <p className="text-[11px] font-bold">Failed payments</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold">
                    {overview.metrics.failed_payments}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold">
                    {overview.metrics.past_due_tenants} past-due tenants
                  </p>
                </div>
                <div className="rounded-[22px] bg-white/12 p-4">
                  <p className="text-[11px] text-white/75">Refunds &amp; coupons</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-white">
                    {refundedCount} / {activeCouponsCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/75">
                    Refunds issued / live coupons
                  </p>
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard tone="warm" className="flex flex-col justify-between gap-4 p-6">
              <div>
                <h2 className="font-[family-name:var(--cd-font-display)] text-base font-bold text-[var(--cd-text)]">
                  Collections &amp; past-due watch
                </h2>
                <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                  Priority accounts in grace retry or trial conversion window.
                </p>
              </div>
              <ul className="flex flex-col gap-2 text-xs">
                {[...subs]
                  .sort((a, b) => (a.status === 'past_due' ? -1 : b.status === 'past_due' ? 1 : 0))
                  .slice(0, 4)
                  .map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-[16px] bg-[var(--cd-surface)] p-3 shadow-[var(--cd-shadow-card)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--cd-text)]">
                          {s.tenant_name}
                        </p>
                        <p className="truncate text-[var(--cd-text-muted)]">
                          {s.plan_name} · {s.billing_period}
                        </p>
                      </div>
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
              <Link
                href={links.subscriptions}
                className="inline-flex min-h-[42px] items-center justify-center rounded-full bg-[var(--cd-surface)] text-xs font-semibold text-[var(--cd-accent-text)] shadow-[var(--cd-shadow-card)]"
              >
                Manage all subscriptions
              </Link>
            </SurfaceCard>
          </section>

          {/* Invoices Ledger Cards */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[var(--cd-text)]">
                Recent platform invoices ledger
              </h2>
              <Link
                href={links.invoices}
                className="rounded-full bg-[var(--cd-surface-tinted)] px-3.5 py-1.5 text-xs font-bold text-[var(--cd-accent-text)]"
              >
                All invoices
              </Link>
            </div>
            {invoices.length === 0 ? (
              <SurfaceCard>
                <p className="text-sm text-[var(--cd-text-muted)]">No invoices issued yet.</p>
              </SurfaceCard>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {invoices.slice(0, 8).map((inv) => (
                  <ListCard
                    key={inv.id}
                    title={<span className="font-mono">{inv.number}</span>}
                    subtitle={inv.tenant_name}
                    metric={formatMasterMoney(inv.total_minor, inv.currency)}
                    metricSublabel={inv.status}
                    action={
                      <StatusPill tone={INV_TONES[inv.status] ?? 'grey'}>{inv.status}</StatusPill>
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </MasterShell>
  );
}
