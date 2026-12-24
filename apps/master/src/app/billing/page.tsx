'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform } from '@counterdesk/contracts/permissions';
import {
  Button,
  ErrorBanner,
  Input,
  LoadingRows,
  ModalDialog,
  PillButton,
  StatusPill,
  SurfaceCard,
} from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { formatMasterMoney, parseMoneyToMinor } from '../../lib/admin-api';
import { useMasterAuth } from '../../lib/master-auth-context';

interface PlanItem {
  _id: string;
  key: string;
  name: string;
  price_monthly_minor: number | null;
  currency: string;
  trial_days: number;
  is_active: boolean;
  limits: {
    max_users: number | null;
    max_appointments_per_month: number | null;
    max_open_cards: number | null;
  };
}

interface SubscriptionItem {
  _id: string;
  tenantId: string;
  plan_id: string;
  status: string;
  gateway: string;
  current_period_end: string | null;
}

interface InvoiceItem {
  _id: string;
  tenantId: string;
  invoice_number: string;
  total_minor: number;
  refunded_minor: number;
  currency: string;
  status: string;
  issued_at: string;
}

interface CouponItem {
  _id: string;
  code: string;
  percent_off: number | null;
  amount_off_minor: number | null;
  is_active: boolean;
}

interface WebhookItem {
  _id: string;
  provider: string;
  event_id: string;
  event_type?: string;
  created_at: string;
}

type BillingTab = 'plans' | 'subscriptions' | 'invoices' | 'coupons' | 'webhooks';

export default function MasterBillingPage() {
  const { me, authedFetch } = useMasterAuth();
  const role = me?.platform_user.role;
  const [tab, setTab] = useState<BillingTab>('plans');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [subs, setSubs] = useState<SubscriptionItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [coupons, setCoupons] = useState<CouponItem[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);

  // Plan modal
  const [planOpen, setPlanOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlanItem | null>(null);
  const [planKey, setPlanKey] = useState('');
  const [planName, setPlanName] = useState('');
  const [planPrice, setPlanPrice] = useState('499');
  const [planTrialDays, setPlanTrialDays] = useState('14');
  const [planMaxUsers, setPlanMaxUsers] = useState('2');
  const [planMaxAppts, setPlanMaxAppts] = useState('300');
  const [planMaxCards, setPlanMaxCards] = useState('200');
  const [planActive, setPlanActive] = useState(true);

  // Coupon modal
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [couponPercent, setCouponPercent] = useState('20');

  // Refund modal
  const [refundTarget, setRefundTarget] = useState<InvoiceItem | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    if (!me || !role) return;
    setLoading(true);
    setError(null);
    try {
      const calls: Array<Promise<void>> = [];
      if (canPlatform(role, 'plans.view')) {
        calls.push(
          authedFetch<{ items: PlanItem[] }>('/admin/v1/plans').then((r) => setPlans(r.items)),
        );
      }
      if (canPlatform(role, 'billing.view')) {
        calls.push(
          authedFetch<{ items: SubscriptionItem[] }>('/admin/v1/subscriptions').then((r) =>
            setSubs(r.items),
          ),
          authedFetch<{ items: InvoiceItem[] }>('/admin/v1/invoices').then((r) =>
            setInvoices(r.items),
          ),
          authedFetch<{ items: WebhookItem[] }>('/admin/v1/webhooks').then((r) =>
            setWebhooks(r.items),
          ),
        );
      }
      if (canPlatform(role, 'billing.coupons')) {
        calls.push(
          authedFetch<{ items: CouponItem[] }>('/admin/v1/coupons').then((r) =>
            setCoupons(r.items),
          ),
        );
      }
      await Promise.all(calls);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load billing data');
    } finally {
      setLoading(false);
    }
  }, [me, role, authedFetch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreatePlan = () => {
    setEditingPlan(null);
    setPlanKey('');
    setPlanName('');
    setPlanPrice('999');
    setPlanTrialDays('14');
    setPlanMaxUsers('6');
    setPlanMaxAppts('1500');
    setPlanMaxCards('1000');
    setPlanActive(true);
    setPlanOpen(true);
  };

  const openEditPlan = (p: PlanItem) => {
    setEditingPlan(p);
    setPlanKey(p.key);
    setPlanName(p.name);
    setPlanPrice(p.price_monthly_minor === null ? '' : String(p.price_monthly_minor / 100));
    setPlanTrialDays(String(p.trial_days));
    setPlanMaxUsers(p.limits.max_users === null ? '' : String(p.limits.max_users));
    setPlanMaxAppts(
      p.limits.max_appointments_per_month === null
        ? ''
        : String(p.limits.max_appointments_per_month),
    );
    setPlanMaxCards(p.limits.max_open_cards === null ? '' : String(p.limits.max_open_cards));
    setPlanActive(p.is_active);
    setPlanOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const priceMinor = planPrice.trim() ? parseMoneyToMinor(planPrice) : null;
      const limits = {
        max_users: planMaxUsers.trim() ? Number(planMaxUsers) : null,
        max_appointments_per_month: planMaxAppts.trim() ? Number(planMaxAppts) : null,
        max_open_cards: planMaxCards.trim() ? Number(planMaxCards) : null,
      };
      if (editingPlan) {
        await authedFetch(`/admin/v1/plans/${editingPlan._id}`, {
          method: 'PATCH',
          body: {
            name: planName,
            price_monthly_minor: priceMinor,
            trial_days: Number(planTrialDays) || 14,
            is_active: planActive,
            limits,
          },
        });
        setMessage(`Updated plan "${planName}".`);
      } else {
        await authedFetch('/admin/v1/plans', {
          method: 'POST',
          body: {
            key: planKey,
            name: planName,
            price_monthly_minor: priceMinor,
            trial_days: Number(planTrialDays) || 14,
            limits,
          },
        });
        setMessage(`Created plan "${planName}".`);
      }
      setPlanOpen(false);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save plan');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authedFetch('/admin/v1/coupons', {
        method: 'POST',
        body: {
          code: couponCode.trim().toUpperCase(),
          percent_off: Number(couponPercent) || 10,
        },
      });
      setCouponOpen(false);
      setCouponCode('');
      setMessage('Coupon created.');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create coupon');
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setBusy(true);
    setError(null);
    try {
      const amountMinor = parseMoneyToMinor(refundAmount);
      await authedFetch(`/admin/v1/invoices/${refundTarget._id}/refund`, {
        method: 'POST',
        body: { amount_minor: amountMinor, reason: refundReason.trim() },
      });
      setRefundTarget(null);
      setMessage(`Refunded ${refundTarget.invoice_number}.`);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Refund failed');
    } finally {
      setBusy(false);
    }
  };

  const canManagePlans = role ? canPlatform(role, 'plans.manage') : false;
  const canCoupons = role ? canPlatform(role, 'billing.coupons') : false;
  const canRefund = role ? canPlatform(role, 'billing.refund') : false;

  const tabs: Array<{ key: BillingTab; label: string; visible: boolean }> = [
    { key: 'plans', label: `Plans (${plans.length})`, visible: true },
    {
      key: 'subscriptions',
      label: `Subscriptions (${subs.length})`,
      visible: Boolean(role && canPlatform(role, 'billing.view')),
    },
    {
      key: 'invoices',
      label: `Invoices (${invoices.length})`,
      visible: Boolean(role && canPlatform(role, 'billing.view')),
    },
    { key: 'coupons', label: `Coupons (${coupons.length})`, visible: canCoupons },
    {
      key: 'webhooks',
      label: `Webhooks (${webhooks.length})`,
      visible: Boolean(role && canPlatform(role, 'billing.view')),
    },
  ];

  return (
    <MasterShell
      title="Billing & Plans"
      primaryAction={
        tab === 'plans' && canManagePlans ? (
          <PillButton variant="burgundy" withArrow onClick={openCreatePlan}>
            New Plan
          </PillButton>
        ) : tab === 'coupons' && canCoupons ? (
          <PillButton variant="burgundy" withArrow onClick={() => setCouponOpen(true)}>
            New Coupon
          </PillButton>
        ) : null
      }
    >
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadAll()} />
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="mb-4 rounded-[20px] border border-[var(--cd-status-green-fg)]/30 bg-[var(--cd-status-green-bg)] px-4 py-3 text-xs font-semibold text-[var(--cd-status-green-fg)]"
        >
          {message}
        </div>
      ) : null}

      <div className="mb-5 flex flex-wrap gap-2">
        {tabs
          .filter((t) => t.visible)
          .map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`min-h-[44px] rounded-full px-4 text-xs font-bold transition-colors ${
                tab === t.key
                  ? 'bg-[var(--cd-burgundy)] text-white shadow-xs'
                  : 'border border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

      {loading ? (
        <LoadingRows count={4} />
      ) : tab === 'plans' ? (
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((p) => (
            <SurfaceCard key={p._id} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs uppercase text-[var(--cd-text-muted)]">
                    {p.key}
                  </span>
                  <StatusPill tone={p.is_active ? 'green' : 'grey'}>
                    {p.is_active ? 'active' : 'inactive'}
                  </StatusPill>
                </div>
                <h2 className="mt-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold">
                  {p.name}
                </h2>
                <p className="mt-1 font-mono text-2xl font-bold text-[var(--cd-accent-text)]">
                  {p.price_monthly_minor !== null
                    ? `${formatMasterMoney(p.price_monthly_minor, p.currency)} / mo`
                    : 'Custom'}
                </p>
                <ul className="mt-3 space-y-1 text-xs text-[var(--cd-text-muted)]">
                  <li>Trial: {p.trial_days} days</li>
                  <li>Max users: {p.limits.max_users ?? 'Unlimited'}</li>
                  <li>Appts/mo: {p.limits.max_appointments_per_month ?? 'Unlimited'}</li>
                  <li>Open cards: {p.limits.max_open_cards ?? 'Unlimited'}</li>
                </ul>
              </div>
              {canManagePlans ? (
                <Button variant="secondary" onClick={() => openEditPlan(p)}>
                  Edit plan
                </Button>
              ) : null}
            </SurfaceCard>
          ))}
        </div>
      ) : tab === 'subscriptions' ? (
        <SurfaceCard className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--cd-border)] text-[var(--cd-text-muted)]">
                <th className="py-2.5 pr-4">Tenant ID</th>
                <th className="py-2.5 pr-4">Gateway</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5">Period End</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cd-border)]">
              {subs.map((s) => (
                <tr key={s._id}>
                  <td className="py-3 pr-4 font-mono">{s.tenantId}</td>
                  <td className="py-3 pr-4">{s.gateway}</td>
                  <td className="py-3 pr-4">
                    <StatusPill tone={s.status === 'active' ? 'green' : 'amber'}>
                      {s.status}
                    </StatusPill>
                  </td>
                  <td className="py-3 font-mono">
                    {s.current_period_end ? String(s.current_period_end).slice(0, 10) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SurfaceCard>
      ) : tab === 'invoices' ? (
        <SurfaceCard className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--cd-border)] text-[var(--cd-text-muted)]">
                <th className="py-2.5 pr-4">Invoice</th>
                <th className="py-2.5 pr-4">Total</th>
                <th className="py-2.5 pr-4">Refunded</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cd-border)]">
              {invoices.map((inv) => (
                <tr key={inv._id}>
                  <td className="py-3 pr-4 font-mono font-semibold">{inv.invoice_number}</td>
                  <td className="py-3 pr-4 font-mono">
                    {formatMasterMoney(inv.total_minor, inv.currency)}
                  </td>
                  <td className="py-3 pr-4 font-mono">
                    {formatMasterMoney(inv.refunded_minor, inv.currency)}
                  </td>
                  <td className="py-3 pr-4">
                    <StatusPill tone={inv.status === 'paid' ? 'green' : 'grey'}>
                      {inv.status}
                    </StatusPill>
                  </td>
                  <td className="py-3 text-right">
                    {canRefund && inv.total_minor > inv.refunded_minor ? (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setRefundTarget(inv);
                          setRefundAmount(String((inv.total_minor - inv.refunded_minor) / 100));
                          setRefundReason('');
                        }}
                        className="min-h-[36px] px-3 text-xs"
                      >
                        Refund
                      </Button>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SurfaceCard>
      ) : tab === 'coupons' ? (
        <SurfaceCard>
          <ul className="divide-y divide-[var(--cd-border)] text-xs">
            {coupons.map((c) => (
              <li key={c._id} className="flex items-center justify-between py-3">
                <div>
                  <span className="font-mono text-sm font-bold">{c.code}</span>
                  <span className="ml-3 text-[var(--cd-text-muted)]">
                    {c.percent_off ? `${c.percent_off}% off` : `${c.amount_off_minor ?? 0} minor off`}
                  </span>
                </div>
                <StatusPill tone={c.is_active ? 'green' : 'grey'}>
                  {c.is_active ? 'active' : 'inactive'}
                </StatusPill>
              </li>
            ))}
            {coupons.length === 0 ? (
              <li className="py-4 text-[var(--cd-text-muted)]">No coupons created yet.</li>
            ) : null}
          </ul>
        </SurfaceCard>
      ) : (
        <SurfaceCard>
          <ul className="divide-y divide-[var(--cd-border)] text-xs">
            {webhooks.map((w) => (
              <li key={w._id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="font-mono font-semibold">
                  {w.provider} · {w.event_id}
                </span>
                <span className="text-[var(--cd-text-muted)]">
                  {String(w.created_at).slice(0, 19).replace('T', ' ')}
                </span>
              </li>
            ))}
            {webhooks.length === 0 ? (
              <li className="py-4 text-[var(--cd-text-muted)]">No gateway webhook events logged yet.</li>
            ) : null}
          </ul>
        </SurfaceCard>
      )}

      <ModalDialog
        open={planOpen}
        title={editingPlan ? `Edit ${editingPlan.name}` : 'Create Plan'}
        onClose={() => setPlanOpen(false)}
      >
        <form onSubmit={handleSavePlan} className="flex flex-col gap-3">
          {!editingPlan ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
                Plan key
              </label>
              <Input
                required
                value={planKey}
                onChange={(e) => setPlanKey(e.target.value)}
                placeholder="enterprise"
              />
            </div>
          ) : null}
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
              Name
            </label>
            <Input required value={planName} onChange={(e) => setPlanName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
                Monthly price (INR)
              </label>
              <Input value={planPrice} onChange={(e) => setPlanPrice(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
                Trial days
              </label>
              <Input
                type="number"
                min={0}
                max={90}
                value={planTrialDays}
                onChange={(e) => setPlanTrialDays(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
                Max users
              </label>
              <Input
                placeholder="∞"
                value={planMaxUsers}
                onChange={(e) => setPlanMaxUsers(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
                Appts/mo
              </label>
              <Input
                placeholder="∞"
                value={planMaxAppts}
                onChange={(e) => setPlanMaxAppts(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
                Open cards
              </label>
              <Input
                placeholder="∞"
                value={planMaxCards}
                onChange={(e) => setPlanMaxCards(e.target.value)}
              />
            </div>
          </div>
          {editingPlan ? (
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={planActive}
                onChange={(e) => setPlanActive(e.target.checked)}
              />
              <span>Plan active for checkout</span>
            </label>
          ) : null}
          <PillButton type="submit" variant="burgundy" disabled={busy}>
            {busy ? 'Saving...' : 'Save plan'}
          </PillButton>
        </form>
      </ModalDialog>

      <ModalDialog open={couponOpen} title="Create Coupon" onClose={() => setCouponOpen(false)}>
        <form onSubmit={handleCreateCoupon} className="flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
              Coupon code
            </label>
            <Input
              required
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="LAUNCH20"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
              Percent off (%)
            </label>
            <Input
              type="number"
              min={1}
              max={100}
              required
              value={couponPercent}
              onChange={(e) => setCouponPercent(e.target.value)}
            />
          </div>
          <PillButton type="submit" variant="burgundy" disabled={busy}>
            {busy ? 'Creating...' : 'Create coupon'}
          </PillButton>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(refundTarget)}
        title={`Refund ${refundTarget?.invoice_number ?? ''}`}
        onClose={() => setRefundTarget(null)}
      >
        <form onSubmit={handleRefund} className="flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
              Amount ({refundTarget?.currency ?? 'INR'})
            </label>
            <Input
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--cd-text-muted)]">
              Reason (required)
            </label>
            <Input
              required
              minLength={3}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Duplicate charge / goodwill"
            />
          </div>
          <PillButton type="submit" variant="danger" disabled={busy}>
            {busy ? 'Refunding...' : 'Issue refund'}
          </PillButton>
        </form>
      </ModalDialog>
    </MasterShell>
  );
}
