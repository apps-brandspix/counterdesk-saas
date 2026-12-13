'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform, type PlatformRole } from '@counterdesk/contracts/permissions';
import { Avatar, Button, Input, Select, StatusPill, SurfaceCard } from '@counterdesk/ui';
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
        <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 text-sm">
          <h2 className="font-semibold">Access restricted</h2>
          <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
            Platform user administration is restricted to Super Admins.
          </p>
        </div>
      </MasterShell>
    );
  }

  return (
    <MasterShell title="Platform users">
      {error ? (
        <div className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-3 text-sm text-[var(--cd-status-red-fg)]">
          {error}
        </div>
      ) : null}

      {canManage ? (
        <SurfaceCard className="mb-5">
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
            <Select
              value={role}
              onChange={(e) => setRole(e.target.value as PlatformRole)}
            >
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
            <Button type="submit" variant="primary" withArrow>
              Add staff
            </Button>
          </form>
        </SurfaceCard>
      ) : null}

      <SurfaceCard className="overflow-hidden p-0">
        <div
          tabIndex={0}
          role="region"
          aria-label="Platform users table"
          className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
        >
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]">
                <th className="px-4 py-3.5">Name</th>
                <th className="px-4 py-3.5">Email</th>
                <th className="px-4 py-3.5">Role</th>
                <th className="px-4 py-3.5">MFA</th>
                <th className="px-4 py-3.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-[var(--cd-border)] last:border-b-0 hover:bg-[var(--cd-surface-muted)]">
                  <td className="px-4 py-3 font-medium">
                    <span className="inline-flex items-center gap-2.5">
                      <Avatar name={u.name} />
                      <span>{u.name}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono">{u.email}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone="blue">{u.role}</StatusPill>
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill tone={u.mfa_enabled ? 'green' : 'amber'}>
                      {u.mfa_enabled ? 'Enabled' : 'Pending'}
                    </StatusPill>
                  </td>
                  <td className="px-4 py-3 capitalize">
                    <StatusPill tone={u.status === 'active' ? 'green' : 'grey'}>
                      {u.status}
                    </StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SurfaceCard>
    </MasterShell>
  );
}
