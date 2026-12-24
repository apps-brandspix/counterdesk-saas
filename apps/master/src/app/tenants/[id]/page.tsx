'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { canPlatform } from '@counterdesk/contracts/permissions';
import {
  Avatar,
  Button,
  Input,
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
    name: string;
    status: string;
    business_type_label: string;
    country_code: string;
    currency: string;
    trial_ends_at: string | null;
    owner_name: string;
    owner_phone: string | null;
    owner_email: string | null;
    subscription_id: string | null;
    plan_id: string | null;
    plan_name: string | null;
    billing_period: string | null;
    current_period_end: string | null;
    plan_limits: {
      max_users?: number | null;
      max_appointments_per_month?: number | null;
      max_open_cards?: number | null;
    } | null;
  };
  usage: { users: number; appointments_this_month: number; open_cards: number };
  users: Array<{
    user_id: string;
    name: string;
    role: string;
    status: string;
    phone_e164: string | null;
    email: string | null;
  }>;
  invoices: Array<{ id: string; number: string; total_minor: number; currency: string; status: string }>;
  notes: Array<{ id: string; body: string; author_name: string; created_at: string }>;
  audit_trail: Array<{ id: string; action: string; actor_type: string; created_at: string }>;
}

export default function MasterTenantDetailPage() {
  const params = useParams<{ id: string }>();
  const { me, authedFetch } = useMasterAuth();
  const [detail, setDetail] = useState<TenantDetailResponse | null>(null);
  const [noteBody, setNoteBody] = useState('');
  const [impReason, setImpReason] = useState('');
  const [impLink, setImpLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [extendOpen, setExtendOpen] = useState(false);
  const [extendDays, setExtendDays] = useState('7');
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const load = useCallback(async () => {
    if (!me || !params.id) {
      return;
    }
    try {
      const res = await authedFetch<TenantDetailResponse>(`/admin/v1/tenants/${params.id}`);
      setDetail(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load tenant');
    }
  }, [me, params.id, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (path: string, body?: unknown, successMsg?: string) => {
    setError(null);
    setMessage(null);
    setActionBusy(true);
    try {
      await authedFetch(path, { method: 'POST', body });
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

  return (
    <MasterShell
      title={detail?.tenant.name ?? 'Tenant detail'}
      primaryAction={
        <Link
          href={role ? getMasterWorkspaceLinks(role).tenants : '/tenants'}
          className="text-sm text-[var(--cd-text-muted)]"
        >
          Back to tenants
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
        <p className="text-sm text-[var(--cd-text-muted)]">Loading tenant...</p>
      ) : (
        <SplitSpecPanel
          spec={
            <SurfaceCard tone="dark" className="flex flex-col gap-5 p-6">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={detail.tenant.name} />
                  <div className="min-w-0">
                    <h2 className="truncate font-[family-name:var(--cd-font-display)] text-lg font-bold text-white">
                      {detail.tenant.name}
                    </h2>
                    <p className="text-xs text-[#6ee7b7]">
                      {detail.tenant.plan_name ?? 'Trial'} · {detail.tenant.status}
                    </p>
                  </div>
                </div>
                <StatusPill tone={detail.tenant.status === 'active' ? 'green' : 'blue'}>
                  {detail.tenant.status}
                </StatusPill>
              </div>

              <div className="rounded-[18px] border border-white/10 bg-white/5 p-3.5 text-xs">
                <p className="text-[11px] uppercase tracking-wider text-white/60">Owner</p>
                <p className="mt-1 text-sm font-semibold text-white">{detail.tenant.owner_name}</p>
                <p className="font-mono text-white/75">
                  {detail.tenant.owner_phone ?? detail.tenant.owner_email}
                </p>
                <p className="mt-2 text-white/60">
                  Period ends{' '}
                  {detail.tenant.current_period_end
                    ? String(detail.tenant.current_period_end).slice(0, 10)
                    : '—'}
                </p>
              </div>

              <div className="flex flex-col gap-2.5 rounded-[18px] border border-white/10 bg-white/5 p-3.5 text-xs">
                <p className="text-[11px] uppercase tracking-wider text-white/60">Usage</p>
                <UsageBar
                  label="Users"
                  used={detail.usage.users}
                  limit={detail.tenant.plan_limits?.max_users ?? null}
                />
                <UsageBar
                  label="Appointments (mo)"
                  used={detail.usage.appointments_this_month}
                  limit={detail.tenant.plan_limits?.max_appointments_per_month ?? null}
                />
                <UsageBar
                  label="Open cards"
                  used={detail.usage.open_cards}
                  limit={detail.tenant.plan_limits?.max_open_cards ?? null}
                />
              </div>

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
                      void handleAction(`/admin/v1/tenants/${detail.tenant.id}/reactivate`)
                    }
                    className="min-h-[44px] w-full rounded-full border border-[#6ee7b7]/40 px-4 text-sm font-medium text-[#6ee7b7] hover:bg-white/10"
                  >
                    Reactivate
                  </button>
                ) : null}
              </div>
            </SurfaceCard>
          }
        >
          {canPlatform(role, 'tenants.impersonate_readonly') ? (
            <SurfaceCard tone="warm">
              <form
                onSubmit={handleImpersonate}
                className="flex flex-wrap items-center gap-2.5"
              >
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
                        {u.role} · {u.status} · {u.phone_e164 ?? u.email}
                      </p>
                    </div>
                    {canPlatform(role, 'tenants.reset_user_access') ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() =>
                          void handleAction(
                            `/admin/v1/tenants/${detail.tenant.id}/users/${u.user_id}/reset-access`,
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
                    void handleAction(`/admin/v1/tenants/${detail.tenant.id}/notes`, {
                      body: noteBody,
                    }).then(() => setNoteBody(''));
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
                {detail.notes.map((n) => (
                  <li key={n.id} className="rounded-[16px] bg-[var(--cd-surface-muted)] p-3 text-xs">
                    <p className="text-sm text-[var(--cd-text)]">{n.body}</p>
                    <p className="mt-1 text-[var(--cd-text-muted)]">
                      {n.author_name} · {String(n.created_at).slice(0, 10)}
                    </p>
                  </li>
                ))}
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
                    key={inv.id}
                    className="flex justify-between rounded-[16px] bg-[var(--cd-surface-muted)] px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-mono font-semibold">{inv.number}</span>
                    <span>
                      {formatMasterMoney(inv.total_minor, inv.currency)} ({inv.status})
                    </span>
                  </li>
                ))}
              </ul>
            </SurfaceCard>

            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold">
                Audit trail
              </h2>
              <ul className="divide-y divide-[var(--cd-border)]">
                {detail.audit_trail.map((ev) => (
                  <li key={ev.id} className="py-2 text-xs">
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
            title={`Extend trial for ${detail.tenant.name}?`}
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
                max={365}
                value={extendDays}
                onChange={(e) => setExtendDays(e.target.value)}
                className="min-h-[40px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            </div>
          </ConfirmDialog>

          <ConfirmDialog
            open={suspendOpen}
            title={`Suspend ${detail.tenant.name}?`}
            description="The tenant will immediately become read-only until reactivated."
            confirmLabel="Suspend tenant"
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
                'Tenant suspended.',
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
        </>
      ) : null}
    </MasterShell>
  );
}
