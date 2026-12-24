'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { canPlatform } from '@counterdesk/contracts/permissions';
import {
  Avatar,
  Button,
  Input,
  Select,
  SplitSpecPanel,
  StatusPill,
  SurfaceCard,
  UsageBar,
} from '@counterdesk/ui';
import { ConfirmDialog } from '../../../components/confirm-dialog';
import { MasterShell } from '../../../components/master-shell';
import { TENANT_APP_URL, formatMasterMoney } from '../../../lib/admin-api';
import { useMasterAuth } from '../../../lib/master-auth-context';
import { getMasterWorkspaceLinks } from '../../../lib/master-routing';

interface TenantDetailResponse {
  tenant: {
    id: string;
    business_name: string;
    business_type_key: string;
    status: string;
    timezone: string;
    currency: string;
    phone: string | null;
    trial_ends_at: string | null;
    created_at: string;
  };
  plan: { _id: string; key: string; name: string } | null;
  subscription: {
    current_period_end: string | null;
    status: string;
    gateway: string;
  } | null;
  limits: {
    max_users: number | null;
    max_appointments_per_month: number | null;
    max_open_cards: number | null;
  } | null;
  usage: { users: number; appointments_this_month: number; open_cards: number };
  users: Array<{
    user_id: string;
    name: string;
    role: string;
    status: string;
    phone: string | null;
    email: string | null;
  }>;
  invoices: Array<{
    _id: string;
    invoice_number: string;
    total_minor: number;
    currency: string;
    status: string;
  }>;
  audit_trail: Array<{
    _id: string;
    action: string;
    actor_type: string;
    metadata?: Record<string, unknown>;
    created_at: string;
  }>;
}

export default function MasterTenantDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { me, authedFetch } = useMasterAuth();
  const [detail, setDetail] = useState<TenantDetailResponse | null>(null);
  const [plans, setPlans] = useState<Array<{ key: string; name: string }>>([]);
  const [selectedPlanKey, setSelectedPlanKey] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');

  const [noteBody, setNoteBody] = useState('');
  const [impReason, setImpReason] = useState('');
  const [impLink, setImpLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [extendOpen, setExtendOpen] = useState(false);
  const [extendDays, setExtendDays] = useState('7');
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const load = useCallback(async () => {
    if (!me || !params.id) {
      return;
    }
    try {
      const [res, plansRes] = await Promise.all([
        authedFetch<TenantDetailResponse>(`/admin/v1/tenants/${params.id}`),
        authedFetch<{ items: Array<{ key: string; name: string }> }>('/admin/v1/plans').catch(
          () => ({ items: [] }),
        ),
      ]);
      setDetail(res);
      setPlans(plansRes.items);
      setSelectedPlanKey(res.plan?.key ?? '');
      setSelectedStatus(res.tenant.status);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load shop');
    }
  }, [me, params.id, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (
    path: string,
    body?: unknown,
    successMsg?: string,
    method: 'POST' | 'PATCH' | 'DELETE' = 'POST',
  ) => {
    setError(null);
    setMessage(null);
    setActionBusy(true);
    try {
      await authedFetch(path, { method, body });
      if (successMsg) {
        setMessage(successMsg);
      }
      await load();
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed');
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleImpersonate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) {
      return;
    }
    if (!TENANT_APP_URL) {
      setError('NEXT_PUBLIC_TENANT_ORIGIN is not configured for impersonation links.');
      return;
    }
    setError(null);
    try {
      const res = await authedFetch<{ access_token: string; expires_at: string }>(
        `/admin/v1/tenants/${detail.tenant.id}/impersonate`,
        { method: 'POST', body: { reason: impReason } },
      );
      setImpLink(
        `${TENANT_APP_URL}/impersonate#token=${encodeURIComponent(res.access_token)}&expires=${encodeURIComponent(res.expires_at)}`,
      );
      setImpReason('');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impersonation failed');
    }
  };

  const role = me?.platform_user.role;
  const ownerUser = detail?.users.find((u) => u.role === 'owner') ?? detail?.users[0];
  const notes = (detail?.audit_trail ?? []).filter((a) => a.action === 'admin.tenant.note_added');

  return (
    <MasterShell
      title={detail?.tenant.business_name ?? 'Shop detail'}
      primaryAction={
        <Link
          href={role ? getMasterWorkspaceLinks(role).tenants : '/tenants'}
          className="text-sm text-[var(--cd-text-muted)]"
        >
          Back to shops
        </Link>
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

      {impLink ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] px-4 py-3 text-xs text-[var(--cd-status-amber-fg)]">
          <span>Read-only 30-minute impersonation token issued and logged.</span>
          <a
            href={impLink}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded bg-[var(--cd-accent)] px-3 py-1.5 font-medium text-white"
          >
            Open Tenant App (read-only)
          </a>
        </div>
      ) : null}

      {!detail || !role ? (
        <p className="text-sm text-[var(--cd-text-muted)]">Loading shop...</p>
      ) : (
        <SplitSpecPanel
          spec={
            <SurfaceCard tone="dark" className="flex flex-col gap-5 p-6">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={detail.tenant.business_name} />
                  <div className="min-w-0">
                    <h2 className="truncate font-[family-name:var(--cd-font-display)] text-lg font-bold text-white">
                      {detail.tenant.business_name}
                    </h2>
                    <p className="text-xs text-[#6ee7b7]">
                      {detail.plan?.name ?? 'Trial'} · {detail.tenant.status}
                    </p>
                  </div>
                </div>
                <StatusPill tone={detail.tenant.status === 'active' ? 'green' : 'blue'}>
                  {detail.tenant.status}
                </StatusPill>
              </div>

              <div className="rounded-[18px] border border-white/10 bg-white/5 p-3.5 text-xs">
                <p className="text-[11px] uppercase tracking-wider text-white/60">Owner</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {ownerUser?.name ?? 'Owner'}
                </p>
                <p className="font-mono text-white/75">
                  {ownerUser?.phone ?? ownerUser?.email ?? detail.tenant.phone ?? '—'}
                </p>
                <p className="mt-2 text-white/60">
                  Period ends{' '}
                  {detail.subscription?.current_period_end
                    ? String(detail.subscription.current_period_end).slice(0, 10)
                    : detail.tenant.trial_ends_at
                      ? String(detail.tenant.trial_ends_at).slice(0, 10)
                      : '—'}
                </p>
              </div>

              <div className="flex flex-col gap-2.5 rounded-[18px] border border-white/10 bg-white/5 p-3.5 text-xs">
                <p className="text-[11px] uppercase tracking-wider text-white/60">Usage</p>
                <UsageBar
                  label="Users"
                  used={detail.usage.users}
                  limit={detail.limits?.max_users ?? null}
                />
                <UsageBar
                  label="Appointments (mo)"
                  used={detail.usage.appointments_this_month}
                  limit={detail.limits?.max_appointments_per_month ?? null}
                />
                <UsageBar
                  label="Open cards"
                  used={detail.usage.open_cards}
                  limit={detail.limits?.max_open_cards ?? null}
                />
              </div>

              {canPlatform(role, 'tenants.edit') ? (
                <div className="flex flex-col gap-2 rounded-[18px] border border-white/10 bg-white/5 p-3.5 text-xs">
                  <p className="text-[11px] uppercase tracking-wider text-white/60">
                    Plan &amp; Status
                  </p>
                  <Select
                    aria-label="Shop plan"
                    value={selectedPlanKey}
                    onChange={(e) => setSelectedPlanKey(e.target.value)}
                    className="bg-white text-black"
                  >
                    {plans.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Shop status"
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                    className="bg-white text-black"
                  >
                    <option value="trial">trial</option>
                    <option value="active">active</option>
                    <option value="past_due">past_due</option>
                    <option value="suspended">suspended</option>
                    <option value="cancelled">cancelled</option>
                  </Select>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={actionBusy}
                    onClick={() =>
                      void handleAction(
                        `/admin/v1/tenants/${detail.tenant.id}`,
                        {
                          ...(selectedPlanKey ? { plan_key: selectedPlanKey } : {}),
                          ...(selectedStatus ? { status: selectedStatus } : {}),
                        },
                        'Shop plan/status updated.',
                        'PATCH',
                      )
                    }
                  >
                    Save plan &amp; status
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-col gap-2 border-t border-white/10 pt-4">
                {canPlatform(role, 'tenants.extend_trial') ? (
                  <Button
                    type="button"
                    variant="primary"
                    withArrow
                    onClick={() => {
                      setExtendDays('7');
                      setExtendOpen(true);
                    }}
                    className="w-full justify-between"
                  >
                    Extend trial
                  </Button>
                ) : null}
                {canPlatform(role, 'tenants.suspend') && detail.tenant.status !== 'suspended' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSuspendReason('');
                      setSuspendOpen(true);
                    }}
                    className="min-h-[44px] w-full rounded-full border border-red-400/40 px-4 text-sm font-medium text-red-300 hover:bg-red-500/15"
                  >
                    Suspend
                  </button>
                ) : null}
                {canPlatform(role, 'tenants.reactivate') && detail.tenant.status === 'suspended' ? (
                  <button
                    type="button"
                    onClick={() =>
                      void handleAction(
                        `/admin/v1/tenants/${detail.tenant.id}/reactivate`,
                        undefined,
                        'Shop reactivated.',
                      )
                    }
                    className="min-h-[44px] w-full rounded-full border border-[#6ee7b7]/40 px-4 text-sm font-medium text-[#6ee7b7] hover:bg-white/10"
                  >
                    Reactivate
                  </button>
                ) : null}
                {canPlatform(role, 'tenants.delete') ? (
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(true)}
                    className="min-h-[44px] w-full rounded-full border border-red-500/50 px-4 text-xs font-semibold text-red-200 hover:bg-red-600/20"
                  >
                    Soft delete shop
                  </button>
                ) : null}
              </div>
            </SurfaceCard>
          }
        >
          {canPlatform(role, 'tenants.impersonate_readonly') ? (
            <SurfaceCard tone="warm">
              <form onSubmit={handleImpersonate} className="flex flex-wrap items-center gap-2.5">
                <Input
                  required
                  minLength={3}
                  value={impReason}
                  onChange={(e) => setImpReason(e.target.value)}
                  placeholder="Reason for read-only support impersonation (required)"
                  className="flex-1"
                />
                <Button type="submit" variant="secondary">
                  Impersonate (read-only)
                </Button>
              </form>
            </SurfaceCard>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">
                Team members ({detail.users.length})
              </h2>
              <ul className="flex flex-col gap-2">
                {detail.users.map((u) => (
                  <li
                    key={u.user_id}
                    className="flex items-center justify-between rounded-[16px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--cd-text)]">{u.name}</p>
                      <p className="text-[var(--cd-text-muted)]">
                        {u.role} · {u.status} · {u.phone ?? u.email}
                      </p>
                    </div>
                    {canPlatform(role, 'tenants.reset_user_access') ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() =>
                          void handleAction(
                            `/admin/v1/tenants/${detail.tenant.id}/users/${u.user_id}/reset-access`,
                            undefined,
                            `Reset access for ${u.name}.`,
                          )
                        }
                        className="min-h-[38px] px-3 text-xs"
                      >
                        Reset access
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </SurfaceCard>

            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">
                Support notes
              </h2>
              {canPlatform(role, 'tenants.notes.write') ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAction(
                      `/admin/v1/tenants/${detail.tenant.id}/notes`,
                      { note: noteBody },
                      'Note saved.',
                    ).then(() => setNoteBody(''));
                  }}
                  className="mb-3 flex gap-2"
                >
                  <Input
                    required
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Add internal support note..."
                    className="flex-1"
                  />
                  <Button type="submit" variant="primary" className="shrink-0">
                    Save
                  </Button>
                </form>
              ) : null}
              <ul className="flex flex-col gap-2">
                {notes.map((n) => (
                  <li key={n._id} className="rounded-[16px] bg-[var(--cd-surface-muted)] p-3 text-xs">
                    <p className="text-sm text-[var(--cd-text)]">
                      {typeof n.metadata?.['note'] === 'string' ? n.metadata['note'] : 'Note added'}
                    </p>
                    <p className="mt-1 text-[var(--cd-text-muted)]">
                      {n.actor_type} · {String(n.created_at).slice(0, 10)}
                    </p>
                  </li>
                ))}
                {notes.length === 0 ? (
                  <li className="text-xs text-[var(--cd-text-muted)]">No support notes yet.</li>
                ) : null}
              </ul>
            </SurfaceCard>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">
                Invoices ({detail.invoices.length})
              </h2>
              <ul className="flex flex-col gap-2">
                {detail.invoices.map((inv) => (
                  <li
                    key={inv._id}
                    className="flex justify-between rounded-[16px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-mono font-semibold">{inv.invoice_number}</span>
                    <span>
                      {formatMasterMoney(inv.total_minor, inv.currency)} ({inv.status})
                    </span>
                  </li>
                ))}
                {detail.invoices.length === 0 ? (
                  <li className="text-xs text-[var(--cd-text-muted)]">No invoices yet.</li>
                ) : null}
              </ul>
            </SurfaceCard>

            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">
                Audit trail
              </h2>
              <ul className="divide-y divide-[var(--cd-border)]">
                {detail.audit_trail.map((ev) => (
                  <li key={ev._id} className="py-2 text-xs">
                    <span className="font-mono font-medium">{ev.action}</span> · {ev.actor_type} ·{' '}
                    {String(ev.created_at).slice(0, 19).replace('T', ' ')}
                  </li>
                ))}
              </ul>
            </SurfaceCard>
          </div>
        </SplitSpecPanel>
      )}
      {detail ? (
        <>
          <ConfirmDialog
            open={extendOpen}
            title={`Extend trial for ${detail.tenant.business_name}?`}
            description="Specify how many days to add to the tenant's trial period."
            confirmLabel="Extend trial"
            variant="primary"
            loading={actionBusy}
            disabled={!Number.isInteger(Number(extendDays)) || Number(extendDays) < 1}
            onConfirm={async () => {
              const days = Number(extendDays);
              if (!Number.isInteger(days) || days < 1) {
                return;
              }
              const ok = await handleAction(
                `/admin/v1/tenants/${detail.tenant.id}/extend-trial`,
                { days },
                `Trial extended by ${days} day(s).`,
              );
              if (ok) {
                setExtendOpen(false);
              }
            }}
            onClose={() => setExtendOpen(false)}
          >
            <div>
              <label
                htmlFor="extend-trial-days"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Days to extend
              </label>
              <input
                id="extend-trial-days"
                type="number"
                min={1}
                max={90}
                value={extendDays}
                onChange={(e) => setExtendDays(e.target.value)}
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            </div>
          </ConfirmDialog>

          <ConfirmDialog
            open={suspendOpen}
            title={`Suspend ${detail.tenant.business_name}?`}
            description="The shop will immediately become read-only until reactivated."
            confirmLabel="Suspend shop"
            variant="danger"
            loading={actionBusy}
            disabled={!suspendReason.trim()}
            onConfirm={async () => {
              const reason = suspendReason.trim();
              if (!reason) {
                return;
              }
              const ok = await handleAction(
                `/admin/v1/tenants/${detail.tenant.id}/suspend`,
                { reason },
                'Shop suspended.',
              );
              if (ok) {
                setSuspendOpen(false);
              }
            }}
            onClose={() => setSuspendOpen(false)}
          >
            <div>
              <label
                htmlFor="suspend-reason"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Reason (required)
              </label>
              <input
                id="suspend-reason"
                type="text"
                required
                placeholder="Reason for suspension"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
          </ConfirmDialog>

          <ConfirmDialog
            open={deleteOpen}
            title={`Soft delete ${detail.tenant.business_name}?`}
            description="This marks the shop as cancelled and deleted."
            confirmLabel="Delete shop"
            variant="danger"
            loading={actionBusy}
            onConfirm={async () => {
              const ok = await handleAction(
                `/admin/v1/tenants/${detail.tenant.id}`,
                undefined,
                'Shop deleted.',
                'DELETE',
              );
              if (ok) {
                setDeleteOpen(false);
                router.replace('/tenants');
              }
            }}
            onClose={() => setDeleteOpen(false)}
          />
        </>
      ) : null}
    </MasterShell>
  );
}
