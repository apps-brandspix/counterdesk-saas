'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform, type PlatformRole } from '@counterdesk/contracts/permissions';
import {
  Avatar,
  AvatarStack,
  Button,
  Input,
  ListCard,
  Select,
  StatusPill,
  SurfaceCard,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { MasterShell } from '../../components/master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';

interface PlatformUserRow {
  id: string;
  email: string;
  name: string;
  role: PlatformRole;
  mfa_enabled: boolean;
  status: 'active' | 'disabled';
}

export default function MasterPlatformUsersPage() {
  const { me, authedFetch } = useMasterAuth();
  const [users, setUsers] = useState<PlatformUserRow[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<PlatformRole>('support');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me || !canPlatform(me.platform_user.role, 'platform_users.view')) return;
    try {
      const res = await authedFetch<{ items: PlatformUserRow[] }>('/admin/v1/platform-users');
      setUsers(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load platform users');
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await authedFetch('/admin/v1/platform-users', {
        method: 'POST',
        body: { email, name, role, password },
      });
      setEmail('');
      setName('');
      setPassword('');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create staff user');
    }
  };

  const canManage = me ? canPlatform(me.platform_user.role, 'platform_users.manage') : false;

  if (me && !canPlatform(me.platform_user.role, 'platform_users.view')) {
    return (
      <MasterShell title="Platform users">
        <SurfaceCard tone="warm" className="p-6 text-sm">
          <h2 className="font-semibold">Access restricted</h2>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            Platform user administration is restricted to Super Admins.
          </p>
        </SurfaceCard>
      </MasterShell>
    );
  }

  return (
    <MasterShell title="Platform users">
      <SurfaceCard tone="dark" className="mb-5 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <TiltedLabelTag tone="blush">Governance Staff</TiltedLabelTag>
          <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold text-white sm:text-3xl">
            Platform{' '}
            <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#F3D9D6]">
              operators
            </span>{' '}
            &amp; MFA status
          </h2>
        </div>
        <AvatarStack
          dark
          headline={String(users.length)}
          names={users.slice(0, 4).map((u) => u.name)}
          caption="platform staff seats"
        />
      </SurfaceCard>

      {error ? (
        <div className="mb-4 rounded-[20px] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {canManage ? (
        <SurfaceCard tone="warm" className="mb-5">
          <form onSubmit={handleInvite} className="grid gap-3 sm:grid-cols-5">
            <Input
              required
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              type="email"
              required
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Select value={role} onChange={(e) => setRole(e.target.value as PlatformRole)}>
              <option value="support">Support</option>
              <option value="finance">Finance</option>
              <option value="super_admin">Super admin</option>
            </Select>
            <Input
              type="password"
              required
              minLength={8}
              placeholder="Temp password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button type="submit" variant="burgundy" withArrow>
              Add staff
            </Button>
          </form>
        </SurfaceCard>
      ) : null}

      <div
        tabIndex={0}
        role="region"
        aria-label="Platform users list"
        className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
      >
        {users.map((u) => (
          <ListCard
            key={u.id}
            leading={<Avatar name={u.name} tone="blush" />}
            title={u.name}
            subtitle={<span className="font-mono">{u.email}</span>}
            footer={
              <div className="flex items-center gap-2">
                <StatusPill tone="blue">{u.role}</StatusPill>
                <StatusPill tone={u.mfa_enabled ? 'green' : 'amber'}>
                  {u.mfa_enabled ? 'MFA Enabled' : 'MFA Pending'}
                </StatusPill>
              </div>
            }
            action={
              <StatusPill tone={u.status === 'active' ? 'green' : 'grey'}>{u.status}</StatusPill>
            }
          />
        ))}
      </div>
    </MasterShell>
  );
}
