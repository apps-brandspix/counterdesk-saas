'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { canTenant, type TenantRole } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  ForbiddenState,
  LoadingRows,
  ModalDialog,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/primitives';
import { ApiClientError } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { getWorkspaceLinks } from '../../lib/role-routing';

interface TeamMember {
  membership_id: string;
  user_id: string;
  name: string;
  email: string | null;
  phone_e164: string | null;
  role: TenantRole;
  status: 'invited' | 'active' | 'deactivated';
  notification_prefs?: {
    digest_enabled?: boolean;
    digest_hour?: number;
    notify_assigned?: boolean;
  };
}

export default function TeamPage() {
  const { me, authedFetch } = useAuth();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    | { type: 'deactivate'; member: TeamMember }
    | { type: 'role'; member: TeamMember; nextRole: TenantRole }
    | null
  >(null);
  const [confirming, setConfirming] = useState(false);
  const [limitReached, setLimitReached] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'manager' | 'staff' | 'practitioner'>('staff');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const [digestEnabled, setDigestEnabled] = useState(true);
  const [digestHour, setDigestHour] = useState(18);

  const loadTeam = useCallback(async () => {
    if (!me || !canTenant(me.role, 'team.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch<{ items: TeamMember[] }>('/api/v1/team');
      setMembers(res.items);
      const self = res.items.find((m) => m.user_id === me.user.id);
      if (self?.notification_prefs) {
        setDigestEnabled(self.notification_prefs.digest_enabled !== false);
        setDigestHour(self.notification_prefs.digest_hour ?? 18);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load team');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setLimitReached(false);
    try {
      await authedFetch('/api/v1/team/invites', {
        method: 'POST',
        body: {
          name,
          phone: phone || undefined,
          email: email || undefined,
          role,
          password: password || undefined,
        },
      });
      setInviteOpen(false);
      setName('');
      setPhone('');
      setEmail('');
      setPassword('');
      await loadTeam();
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.code === 'plan_limit_reached') {
        setLimitReached(true);
        setInviteOpen(false);
      }
      setError(err instanceof Error ? err.message : 'Failed to invite member');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (member: TeamMember, nextRole: TenantRole) => {
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/api/v1/team/${member.user_id}`, {
        method: 'PATCH',
        body: { role: nextRole },
      });
      setMessage(`Updated ${member.name}'s role to ${nextRole}.`);
      await loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not change role');
    }
  };

  const handleDeactivate = async (member: TeamMember) => {
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/api/v1/team/${member.user_id}`, { method: 'DELETE' });
      setMessage(`Deactivated ${member.name}.`);
      await loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not deactivate user');
    }
  };

  const handleSavePrefs = async () => {
    try {
      await authedFetch('/api/v1/team/me/notifications', {
        method: 'PATCH',
        body: { digest_enabled: digestEnabled, digest_hour: digestHour },
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save notification preferences');
    }
  };

  if (!me) {
    return null;
  }

  return (
    <AppShell
      title="Team & alerts"
      primaryAction={
        canTenant(me.role, 'team.invite') ? (
          <Button variant="primary" onClick={() => setInviteOpen(true)}>
            <Plus className="h-4 w-4" />
            Invite member
          </Button>
        ) : null
      }
    >
      {!canTenant(me.role, 'team.view') ? (
        <ForbiddenState />
      ) : (
        <div className="flex flex-col gap-5">
          {limitReached ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] px-4 py-3 text-sm text-[var(--cd-status-amber-fg)]">
              <span>Team member limit reached on your current plan.</span>
              {canTenant(me.role, 'billing.view') ? (
                <Link href={getWorkspaceLinks(me.role).billing} className="font-semibold underline">
                  Upgrade plan
                </Link>
              ) : null}
            </div>
          ) : null}

          {error ? <ErrorBanner message={error} onRetry={() => void loadTeam()} /> : null}
          {message ? (
            <div
              role="status"
              className="rounded-lg border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-3 text-sm text-[var(--cd-status-green-fg)]"
            >
              {message}
            </div>
          ) : null}

          {loading ? (
            <LoadingRows count={4} />
          ) : (
            <SurfaceCard className="p-0">
              <ul className="divide-y divide-[var(--cd-border)]">
                {members.map((m) => (
                  <li
                    key={m.membership_id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-[var(--cd-text)]">
                          {m.name}
                        </p>
                        <StatusPill tone={m.status === 'active' ? 'green' : 'grey'}>
                          {m.status}
                        </StatusPill>
                      </div>
                      <p className="truncate font-mono text-xs text-[var(--cd-text-muted)]">
                        {m.phone_e164 ?? m.email}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {canTenant(me.role, 'team.manage_roles') && m.user_id !== me.user.id ? (
                        <select
                          aria-label={`Role for ${m.name}`}
                          value={m.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as TenantRole;
                            if (nextRole !== m.role) {
                              setPendingAction({ type: 'role', member: m, nextRole });
                            }
                          }}
                          className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 text-xs capitalize"
                        >
                          <option value="owner">owner</option>
                          <option value="manager">manager</option>
                          <option value="staff">staff</option>
                          <option value="practitioner">practitioner</option>
                        </select>
                      ) : (
                        <StatusPill tone="blue">{m.role}</StatusPill>
                      )}

                      {canTenant(me.role, 'team.deactivate') &&
                      m.user_id !== me.user.id &&
                      m.status !== 'deactivated' ? (
                        <Button
                          variant="danger"
                          className="min-h-[40px] px-3 text-xs"
                          onClick={() => setPendingAction({ type: 'deactivate', member: m })}
                        >
                          Deactivate
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </SurfaceCard>
          )}

          <SurfaceCard>
            <h2 className="mb-3 text-sm font-semibold text-[var(--cd-text)]">
              Reminder digest preferences
            </h2>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={digestEnabled}
                  onChange={(e) => setDigestEnabled(e.target.checked)}
                  className="h-4 w-4"
                />
                Daily reminder digest
              </label>
              <select
                aria-label="Digest hour"
                value={digestHour}
                onChange={(e) => setDigestHour(Number(e.target.value))}
                className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              >
                {[8, 9, 10, 17, 18, 19, 20].map((hr) => (
                  <option key={hr} value={hr}>
                    {String(hr).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
              <Button variant="secondary" onClick={() => void handleSavePrefs()}>
                Save alert prefs
              </Button>
            </div>
          </SurfaceCard>
        </div>
      )}

      <ModalDialog open={inviteOpen} title="Invite team member" onClose={() => setInviteOpen(false)}>
        <form onSubmit={handleInvite} className="flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-xs text-[var(--cd-text-muted)]">Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--cd-text-muted)]">Phone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--cd-text-muted)]">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@shop.in"
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--cd-text-muted)]">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'manager' | 'staff' | 'practitioner')}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            >
              <option value="staff">Staff</option>
              <option value="practitioner">{me.preset?.practitioner_label ?? 'Practitioner'}</option>
              <option value="manager">Manager</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--cd-text-muted)]">
              Initial password (optional)
            </label>
            <input
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Inviting...' : 'Send invite'}
            </Button>
          </div>
        </form>
      </ModalDialog>
      <ConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction?.type === 'deactivate'
            ? `Deactivate ${pendingAction.member.name}?`
            : pendingAction?.type === 'role'
              ? `Change role for ${pendingAction.member.name}?`
              : ''
        }
        description={
          pendingAction?.type === 'deactivate'
            ? `${pendingAction.member.name} will immediately lose access to this workspace.`
            : pendingAction?.type === 'role'
              ? `Change ${pendingAction.member.name}'s role from ${pendingAction.member.role} to ${pendingAction.nextRole}? Their permissions will update immediately.`
              : ''
        }
        confirmLabel={pendingAction?.type === 'deactivate' ? 'Deactivate' : 'Change role'}
        variant={pendingAction?.type === 'deactivate' ? 'danger' : 'primary'}
        loading={confirming}
        onConfirm={async () => {
          if (!pendingAction) {
            return;
          }
          setConfirming(true);
          if (pendingAction.type === 'deactivate') {
            await handleDeactivate(pendingAction.member);
          } else {
            await handleRoleChange(pendingAction.member, pendingAction.nextRole);
          }
          setConfirming(false);
          setPendingAction(null);
        }}
        onClose={() => setPendingAction(null)}
      />
    </AppShell>
  );
}
