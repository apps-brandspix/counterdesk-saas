'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { canPlatform, type PlatformRole } from '@counterdesk/contracts/permissions';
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
        <form
          onSubmit={handleInvite}
          className="mb-5 grid gap-2 rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 sm:grid-cols-5"
        >
          <input
            required
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-[38px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs"
          />
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-[38px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as PlatformRole)}
            className="min-h-[38px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs"
          >
            <option value="support">Support</option>
            <option value="finance">Finance</option>
            <option value="super_admin">Super admin</option>
          </select>
          <input
            type="password"
            required
            minLength={8}
            placeholder="Temp password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="min-h-[38px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs"
          />
          <button
            type="submit"
            className="min-h-[38px] rounded-md bg-[var(--cd-accent)] px-3 text-xs font-medium text-white"
          >
            Add staff
          </button>
        </form>
      ) : null}

      <div
        tabIndex={0}
        role="region"
        aria-label="Platform users table"
        className="overflow-x-auto rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
      >
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--cd-border)] text-[var(--cd-text-muted)]">
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">MFA</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-[var(--cd-border)] last:border-b-0">
                <td className="px-4 py-3 font-medium">{u.name}</td>
                <td className="px-4 py-3 font-mono">{u.email}</td>
                <td className="px-4 py-3">{u.role}</td>
                <td className="px-4 py-3">{u.mfa_enabled ? 'Enabled' : 'Pending'}</td>
                <td className="px-4 py-3 capitalize">{u.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </MasterShell>
  );
}
