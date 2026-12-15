'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import { canTenant, type TenantRole } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  AvatarStack,
  Button,
  ConfirmDialog,
  ErrorBanner,
  ForbiddenState,
  Input,
  ListCard,
  LoadingRows,
  ModalDialog,
  PillButton,
  Select,
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
} from '../../components/ui/primitives';
import { ApiClientError } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { formatDateInZone } from '../../lib/format';
import { getWorkspaceLinks } from '../../lib/role-routing';

interface TeamMember {
  membership_id: string;
  user_id: string;
  name: string;
  email: string | null;
  phone_e164: string | null;
  role: TenantRole;
  status: 'invited' | 'active' | 'deactivated';
  invite_expires_at?: string | null;
  notification_prefs?: {
    digest_enabled?: boolean;
    digest_hour?: number;
    notify_assigned?: boolean;
  };
}

interface CreatedInvitation {
  membership_id: string;
  name: string;
  role: TenantRole;
  email: string | null;
  phone_e164: string | null;
  invite_code: string;
  invite_expires_at: string;
}

export default function TeamPage() {
  const { me, authedFetch } = useAuth();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    | { type: 'deactivate'; member: TeamMember }
    | { type: 'revoke'; member: TeamMember }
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
  const [saving, setSaving] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<CreatedInvitation | null>(null);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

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
    setMessage(null);
    setLimitReached(false);
    try {
      const res = await authedFetch<CreatedInvitation>('/api/v1/team/invites', {
        method: 'POST',
        body: {
          name,
          phone: phone || undefined,
          email: email || undefined,
          role,
        },
      });
      setInviteOpen(false);
      setName('');
      setPhone('');
      setEmail('');
      setCreatedInvite(res);
      setMessage(`Invitation created for ${res.name} (${res.role}).`);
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

  const handleRevokeInvite = async (member: TeamMember) => {
    setError(null);
    setMessage(null);
    try {
      await authedFetch(`/api/v1/team/invites/${member.membership_id}`, { method: 'DELETE' });
      setMessage(`Revoked invitation for ${member.name}.`);
      await loadTeam();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not revoke invitation');
    }
  };

  const handleCopy = async (kind: 'code' | 'link', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(kind);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setError('Could not copy automatically. Copy the code manually from the box.');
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

  const tz = me.active_tenant?.timezone ?? 'UTC';
  const activeMembers = members.filter((m) => m.status === 'active');
  const pendingInvites = members.filter((m) => m.status === 'invited');
  const deactivatedMembers = members.filter((m) => m.status === 'deactivated');

  return (
    <AppShell
      title="Team & alerts"
      primaryAction={
        canTenant(me.role, 'team.invite') ? (
          <PillButton variant="orange" withArrow onClick={() => setInviteOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Invite member
          </PillButton>
        ) : null
      }
    >
      {!canTenant(me.role, 'team.view') ? (
        <ForbiddenState />
      ) : (
        <div className="flex flex-col gap-5">
          <SurfaceCard tone="dark" className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div>
              <TiltedLabelTag tone="mint">RBAC &amp; Team</TiltedLabelTag>
              <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-white sm:text-3xl">
                Roles, invites &amp;{' '}
                <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                  daily alerts
                </span>
              </h2>
            </div>
            <AvatarStack
              dark
              headline={String(activeMembers.length)}
              names={activeMembers.slice(0, 4).map((m) => m.name)}
              caption={`${activeMembers.length} active · ${pendingInvites.length} pending`}
            />
          </SurfaceCard>

          {limitReached ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] px-4 py-3 text-sm font-semibold text-[var(--cd-status-amber-fg)]">
              <span>Team member limit reached on your current plan.</span>
              {canTenant(me.role, 'billing.view') ? (
                <Link href={getWorkspaceLinks(me.role).billing} className="font-bold underline">
                  Upgrade plan
                </Link>
              ) : null}
            </div>
          ) : null}

          {error ? <ErrorBanner message={error} onRetry={() => void loadTeam()} /> : null}
          {message ? (
            <div
              role="status"
              className="rounded-[22px] border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-3 text-sm font-semibold text-[var(--cd-status-green-fg)]"
            >
              {message}
            </div>
          ) : null}

          {createdInvite ? (
            <SurfaceCard tone="sage" className="flex flex-col gap-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-[family-name:var(--cd-font-display)] text-base font-extrabold text-[#06301D] dark:text-white">
                    Share invitation with {createdInvite.name} ({createdInvite.role})
                  </h2>
                  <p className="mt-0.5 text-xs text-[#0B4D2E] dark:text-[#B7E8C0]">
                    For security, this single-use code is displayed only once and expires on{' '}
                    {formatDateInZone(createdInvite.invite_expires_at, tz)}.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-[40px] px-3 text-xs"
                  onClick={() => setCreatedInvite(null)}
                >
                  Dismiss
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <code
                  data-testid="generated-invite-code"
                  className="rounded-[14px] border border-[var(--cd-border-strong)] bg-[var(--cd-surface)] px-3.5 py-2 font-mono text-sm font-bold text-[var(--cd-text)]"
                >
                  {createdInvite.invite_code}
                </code>
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-[44px] px-4 text-xs"
                  onClick={() => void handleCopy('code', createdInvite.invite_code)}
                >
                  {copiedField === 'code' ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedField === 'code' ? 'Copied code' : 'Copy code'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-[44px] px-4 text-xs"
                  onClick={() =>
                    void handleCopy(
                      'link',
                      `${window.location.origin}/app/login?type=employee&mode=register#invite=${encodeURIComponent(createdInvite.invite_code)}`,
                    )
                  }
                >
                  {copiedField === 'link' ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedField === 'link' ? 'Copied link' : 'Copy invite link'}
                </Button>
              </div>
            </SurfaceCard>
          ) : null}

          {loading ? (
            <LoadingRows count={4} />
          ) : (
            <div className="flex flex-col gap-6">
              {/* Active Employees */}
              <section aria-label="Active employees" className="flex flex-col gap-3">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                  Active employees ({activeMembers.length})
                </h2>
                <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {activeMembers.map((m) => (
                    <li key={m.membership_id}>
                      <ListCard
                        leading={<Avatar name={m.name} tone="peach" />}
                        title={
                          <span className="flex items-center gap-2">
                            <span className="truncate">{m.name}</span>
                            <StatusPill tone="green">{m.status}</StatusPill>
                          </span>
                        }
                        subtitle={
                          <span className="font-mono">{m.phone_e164 ?? m.email ?? '—'}</span>
                        }
                        action={
                          <div className="flex flex-wrap items-center gap-2">
                            {canTenant(me.role, 'team.manage_roles') &&
                            m.user_id !== me.user.id ? (
                              <Select
                                aria-label={`Role for ${m.name}`}
                                value={m.role}
                                onChange={(e) => {
                                  const nextRole = e.target.value as TenantRole;
                                  if (nextRole !== m.role) {
                                    setPendingAction({ type: 'role', member: m, nextRole });
                                  }
                                }}
                                className="w-36 capitalize"
                              >
                                <option value="owner">owner</option>
                                <option value="manager">manager</option>
                                <option value="staff">staff</option>
                                <option value="practitioner">practitioner</option>
                              </Select>
                            ) : (
                              <StatusPill tone="blue">{m.role}</StatusPill>
                            )}

                            {canTenant(me.role, 'team.deactivate') &&
                            m.user_id !== me.user.id &&
                            m.role !== 'owner' ? (
                              <Button
                                variant="danger"
                                className="min-h-[42px] px-3.5 text-xs"
                                onClick={() => setPendingAction({ type: 'deactivate', member: m })}
                              >
                                Deactivate
                              </Button>
                            ) : null}
                          </div>
                        }
                      />
                    </li>
                  ))}
                </ul>
              </section>

              {/* Pending Invitations */}
              <section aria-label="Pending invitations" className="flex flex-col gap-3">
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-extrabold text-[var(--cd-text)]">
                  Pending invitations ({pendingInvites.length})
                </h2>
                {pendingInvites.length === 0 ? (
                  <SurfaceCard tone="warm" className="p-4 text-xs text-[var(--cd-text-muted)]">
                    No pending employee invitations right now. Use &ldquo;Invite member&rdquo; to
                    generate a single-use invitation code.
                  </SurfaceCard>
                ) : (
                  <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                    {pendingInvites.map((m) => (
                      <li key={m.membership_id}>
                        <ListCard
                          leading={<Avatar name={m.name} tone="mint" />}
                          title={
                            <span className="flex items-center gap-2">
                              <span className="truncate">{m.name}</span>
                              <StatusPill tone="amber">invited</StatusPill>
                            </span>
                          }
                          subtitle={
                            <span>
                              <span className="font-mono">{m.phone_e164 ?? m.email}</span>
                              {m.invite_expires_at
                                ? ` · Expires ${formatDateInZone(m.invite_expires_at, tz)}`
                                : ''}
                            </span>
                          }
                          action={
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusPill tone="blue">{m.role}</StatusPill>
                              {canTenant(me.role, 'team.invite') ? (
                                <Button
                                  variant="danger"
                                  className="min-h-[42px] px-3.5 text-xs"
                                  onClick={() => setPendingAction({ type: 'revoke', member: m })}
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Revoke
                                </Button>
                              ) : null}
                            </div>
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {deactivatedMembers.length > 0 ? (
                <section aria-label="Deactivated employees" className="flex flex-col gap-3">
                  <h2 className="font-[family-name:var(--cd-font-display)] text-base font-bold text-[var(--cd-text-muted)]">
                    Deactivated ({deactivatedMembers.length})
                  </h2>
                  <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {deactivatedMembers.map((m) => (
                      <li key={m.membership_id}>
                        <ListCard
                          leading={<Avatar name={m.name} />}
                          title={
                            <span className="flex items-center gap-2">
                              <span className="truncate">{m.name}</span>
                              <StatusPill tone="grey">deactivated</StatusPill>
                            </span>
                          }
                          subtitle={<span className="font-mono">{m.phone_e164 ?? m.email}</span>}
                          action={<StatusPill tone="grey">{m.role}</StatusPill>}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          )}

          <SurfaceCard tone="warm">
            <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
              Reminder digest preferences
            </h2>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={digestEnabled}
                  onChange={(e) => setDigestEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--cd-accent)]"
                />
                Daily reminder digest
              </label>
              <Select
                aria-label="Digest hour"
                value={digestHour}
                onChange={(e) => setDigestHour(Number(e.target.value))}
                className="w-28"
              >
                {[8, 9, 10, 17, 18, 19, 20].map((hr) => (
                  <option key={hr} value={hr}>
                    {String(hr).padStart(2, '0')}:00
                  </option>
                ))}
              </Select>
              <Button variant="secondary" onClick={() => void handleSavePrefs()}>
                Save alert prefs
              </Button>
            </div>
          </SurfaceCard>
        </div>
      )}

      <ModalDialog open={inviteOpen} title="Invite team member" onClose={() => setInviteOpen(false)}>
        <form onSubmit={handleInvite} className="flex flex-col gap-3.5">
          <div>
            <label
              htmlFor="invite-name"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Name
            </label>
            <Input
              id="invite-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="invite-phone"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Phone
            </label>
            <Input
              id="invite-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
            />
          </div>
          <div>
            <label
              htmlFor="invite-email"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Email
            </label>
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@shop.in"
            />
          </div>
          <div>
            <label
              htmlFor="invite-role"
              className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
            >
              Role
            </label>
            <Select
              id="invite-role"
              value={role}
              onChange={(e) => setRole(e.target.value as 'manager' | 'staff' | 'practitioner')}
            >
              <option value="staff">Staff</option>
              <option value="practitioner">{me.preset?.practitioner_label ?? 'Practitioner'}</option>
              <option value="manager">Manager</option>
            </Select>
          </div>
          <p className="text-xs text-[var(--cd-text-muted)]">
            Generates a secure single-use invitation code valid for 7 days. The employee sets their
            own password when accepting.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" withArrow disabled={saving}>
              {saving ? 'Generating invite...' : 'Send invite'}
            </Button>
          </div>
        </form>
      </ModalDialog>
      <ConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction?.type === 'deactivate'
            ? `Deactivate ${pendingAction.member.name}?`
            : pendingAction?.type === 'revoke'
              ? `Revoke invitation for ${pendingAction.member.name}?`
              : pendingAction?.type === 'role'
                ? `Change role for ${pendingAction.member.name}?`
                : ''
        }
        description={
          pendingAction?.type === 'deactivate'
            ? `${pendingAction.member.name} will immediately lose access to this workspace.`
            : pendingAction?.type === 'revoke'
              ? `The unused invitation code for ${pendingAction.member.name} will immediately stop working.`
              : pendingAction?.type === 'role'
                ? `Change ${pendingAction.member.name}'s role from ${pendingAction.member.role} to ${pendingAction.nextRole}? Their permissions will update immediately.`
                : ''
        }
        confirmLabel={
          pendingAction?.type === 'deactivate'
            ? 'Deactivate'
            : pendingAction?.type === 'revoke'
              ? 'Revoke invite'
              : 'Change role'
        }
        variant={pendingAction?.type === 'role' ? 'primary' : 'danger'}
        loading={confirming}
        onConfirm={async () => {
          if (!pendingAction) {
            return;
          }
          setConfirming(true);
          if (pendingAction.type === 'deactivate') {
            await handleDeactivate(pendingAction.member);
          } else if (pendingAction.type === 'revoke') {
            await handleRevokeInvite(pendingAction.member);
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
