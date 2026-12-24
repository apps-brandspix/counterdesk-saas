'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform, type PlatformRole } from '@counterdesk/contracts/permissions';
import {
  Button,
  ErrorBanner,
  Input,
  LoadingRows,
  ModalDialog,
  PillButton,
  Select,
  StatusPill,
  SurfaceCard,
} from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';

interface PlatformUserItem {
  id: string;
  email: string;
  name: string;
  role: PlatformRole;
  totp_enabled: boolean;
  mfa_required: boolean;
  is_active: boolean;
  created_at: string;
}

interface AuditLogItem {
  id: string;
  actor_type: string;
  actor_id: string | null;
  tenant_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  created_at: string;
}

export default function MasterTeamAuditPage() {
  const { me, authedFetch, logout } = useMasterAuth();
  const role = me?.platform_user.role;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [users, setUsers] = useState<PlatformUserItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [masterOtpRequired, setMasterOtpRequired] = useState<boolean>(
    me?.security?.master_otp_required ?? true,
  );
  const [actionFilter, setActionFilter] = useState('');

  // Add staff modal
  const [createOpen, setCreateOpen] = useState(false);
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<PlatformRole>('support');
  const [staffPassword, setStaffPassword] = useState('');

  // Change own password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const canViewUsers = role ? canPlatform(role, 'platform_users.view') : false;
  const canManageUsers = role ? canPlatform(role, 'platform_users.manage') : false;
  const canViewAudit = role ? canPlatform(role, 'audit_log.view') : false;

  const loadAll = useCallback(async () => {
    if (!me || !role) return;
    setLoading(true);
    setError(null);
    try {
      const [uRes, aRes, sRes] = await Promise.all([
        canViewUsers
          ? authedFetch<{ items: PlatformUserItem[] }>('/admin/v1/platform-users')
          : Promise.resolve({ items: [] }),
        canViewAudit
          ? authedFetch<{ items: AuditLogItem[] }>(
              `/admin/v1/audit-log${actionFilter.trim() ? `?action=${encodeURIComponent(actionFilter.trim())}` : ''}`,
            )
          : Promise.resolve({ items: [] }),
        canViewUsers
          ? authedFetch<{ master_otp_required: boolean }>('/admin/v1/security')
          : Promise.resolve({ master_otp_required: true }),
      ]);
      setUsers(uRes.items);
      setAuditLogs(aRes.items);
      setMasterOtpRequired(sRes.master_otp_required);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load team and audit logs');
    } finally {
      setLoading(false);
    }
  }, [me, role, canViewUsers, canViewAudit, actionFilter, authedFetch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authedFetch('/admin/v1/platform-users', {
        method: 'POST',
        body: {
          email: staffEmail.trim(),
          name: staffName.trim(),
          role: staffRole,
          password: staffPassword,
        },
      });
      setCreateOpen(false);
      setStaffEmail('');
      setStaffName('');
      setStaffPassword('');
      setMessage('Platform staff account created (MFA required on their first login).');
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create staff user');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateUser = async (
    id: string,
    patch: { is_active?: boolean; reset_mfa?: boolean; mfa_required?: boolean },
    successText: string,
  ) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/admin/v1/platform-users/${id}`, {
        method: 'PATCH',
        body: patch,
      });
      setMessage(successText);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update platform user');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleGlobalOtp = async (nextRequired: boolean) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await authedFetch<{ master_otp_required: boolean }>('/admin/v1/security', {
        method: 'PATCH',
        body: { master_otp_required: nextRequired },
      });
      setMasterOtpRequired(res.master_otp_required);
      setMessage(
        res.master_otp_required
          ? 'Master console OTP verification turned ON globally.'
          : 'Master console OTP verification turned OFF globally (password-only login active).',
      );
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update OTP policy');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authedFetch('/admin/v1/auth/change-password', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Password updated and older sessions revoked. Signing out...');
      await logout();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to change password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MasterShell
      title="Team & Audit"
      primaryAction={
        canManageUsers ? (
          <PillButton variant="burgundy" withArrow onClick={() => setCreateOpen(true)}>
            Add Staff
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

      {loading ? (
        <LoadingRows count={4} />
      ) : (
        <div className="flex flex-col gap-6">
          {canViewUsers ? (
            <SurfaceCard className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-[family-name:var(--cd-font-display)] text-base font-bold">
                    Master OTP Login Policy
                  </h2>
                  <StatusPill tone={masterOtpRequired ? 'green' : 'amber'}>
                    {masterOtpRequired ? 'OTP required (Global)' : 'OTP off (Global)'}
                  </StatusPill>
                </div>
                <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                  Turn TOTP verification ON or OFF across all Master accounts, or toggle it per
                  staff account below.
                </p>
              </div>
              {canManageUsers ? (
                <Button
                  type="button"
                  variant={masterOtpRequired ? 'secondary' : 'primary'}
                  disabled={busy}
                  aria-pressed={masterOtpRequired}
                  onClick={() => void handleToggleGlobalOtp(!masterOtpRequired)}
                >
                  {masterOtpRequired ? 'Turn Master OTP OFF' : 'Turn Master OTP ON'}
                </Button>
              ) : null}
            </SurfaceCard>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-[1.4fr_0.9fr]">
            {canViewUsers ? (
              <SurfaceCard>
                <h2 className="mb-4 font-[family-name:var(--cd-font-display)] text-lg font-bold">
                  Platform Staff ({users.length})
                </h2>
                <ul className="divide-y divide-[var(--cd-border)] text-xs">
                  {users.map((u) => {
                    const isSelf = u.id === me?.platform_user.id;
                    const otpEnabledForAccount = u.mfa_required ?? true;
                    return (
                      <li
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div>
                          <p className="font-bold text-[var(--cd-text)]">
                            {u.name} {isSelf ? '(You)' : ''}
                          </p>
                          <p className="font-mono text-[var(--cd-text-muted)]">
                            {u.email} · {u.role}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill tone={otpEnabledForAccount && masterOtpRequired ? 'green' : 'amber'}>
                            {otpEnabledForAccount ? 'OTP on' : 'OTP off'}
                          </StatusPill>
                          <StatusPill tone={u.totp_enabled ? 'blue' : 'grey'}>
                            {u.totp_enabled ? 'TOTP ready' : 'TOTP pending'}
                          </StatusPill>
                          <StatusPill tone={u.is_active ? 'green' : 'grey'}>
                            {u.is_active ? 'active' : 'disabled'}
                          </StatusPill>
                          {canManageUsers ? (
                            <Button
                              variant="secondary"
                              disabled={busy}
                              onClick={() =>
                                void handleUpdateUser(
                                  u.id,
                                  { mfa_required: !otpEnabledForAccount },
                                  `Turned OTP login ${!otpEnabledForAccount ? 'ON' : 'OFF'} for ${u.email}.`,
                                )
                              }
                              className="min-h-[34px] px-3 text-xs"
                            >
                              {otpEnabledForAccount ? 'Turn OTP OFF' : 'Turn OTP ON'}
                            </Button>
                          ) : null}
                          {canManageUsers && !isSelf ? (
                            <>
                              <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() =>
                                  void handleUpdateUser(
                                    u.id,
                                    { is_active: !u.is_active },
                                    `${u.email} ${u.is_active ? 'disabled' : 'reactivated'}.`,
                                  )
                                }
                                className="min-h-[34px] px-3 text-xs"
                              >
                                {u.is_active ? 'Disable' : 'Enable'}
                              </Button>
                              {u.totp_enabled ? (
                                <Button
                                  variant="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleUpdateUser(
                                      u.id,
                                      { reset_mfa: true },
                                      `Reset MFA for ${u.email}.`,
                                    )
                                  }
                                  className="min-h-[34px] px-3 text-xs"
                                >
                                  Reset MFA
                                </Button>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </SurfaceCard>
            ) : null}

            <SurfaceCard>
              <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-lg font-bold">
                Rotate My Password
              </h2>
              <form onSubmit={handleChangePassword} className="flex flex-col gap-3">
                <Input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                />
                <Input
                  type="password"
                  required
                  minLength={12}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 12 chars)"
                />
                <PillButton type="submit" variant="burgundy" disabled={busy}>
                  {busy ? 'Updating...' : 'Update password'}
                </PillButton>
              </form>
            </SurfaceCard>
          </div>

          {canViewAudit ? (
            <SurfaceCard>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-bold">
                  Audit Log
                </h2>
                <Input
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  placeholder="Filter by action (e.g. master.login)"
                  className="max-w-xs"
                />
              </div>
              <ul className="divide-y divide-[var(--cd-border)] text-xs">
                {auditLogs.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <span className="font-mono font-bold">{a.action}</span>
                      <span className="ml-2 text-[var(--cd-text-muted)]">
                        {a.target_type} {a.target_id ? `(${a.target_id})` : ''}
                      </span>
                    </div>
                    <span className="font-mono text-[var(--cd-text-muted)]">
                      {String(a.created_at).slice(0, 19).replace('T', ' ')}
                    </span>
                  </li>
                ))}
                {auditLogs.length === 0 ? (
                  <li className="py-4 text-[var(--cd-text-muted)]">No audit events match filter.</li>
                ) : null}
              </ul>
            </SurfaceCard>
          ) : null}
        </div>
      )}

      <ModalDialog open={createOpen} title="Add Platform Staff" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreateUser} className="flex flex-col gap-3">
          <Input
            required
            value={staffName}
            onChange={(e) => setStaffName(e.target.value)}
            placeholder="Full name"
          />
          <Input
            type="email"
            required
            value={staffEmail}
            onChange={(e) => setStaffEmail(e.target.value)}
            placeholder="staff@servicecard.app"
          />
          <Select value={staffRole} onChange={(e) => setStaffRole(e.target.value as PlatformRole)}>
            <option value="support">Support Desk</option>
            <option value="finance">Finance Desk</option>
            <option value="super_admin">Super Admin</option>
          </Select>
          <Input
            type="password"
            required
            minLength={12}
            value={staffPassword}
            onChange={(e) => setStaffPassword(e.target.value)}
            placeholder="Temporary password (min 12 chars)"
          />
          <PillButton type="submit" variant="burgundy" disabled={busy}>
            {busy ? 'Creating...' : 'Create staff user'}
          </PillButton>
        </form>
      </ModalDialog>
    </MasterShell>
  );
}
