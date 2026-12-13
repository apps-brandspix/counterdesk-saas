'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { canPlatform, type PlatformCapability } from '@counterdesk/contracts/permissions';
import { StatusPill, SurfaceCard } from '@counterdesk/ui';
import { MasterShell } from '../master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';

const CAPABILITY_BADGES: Array<{ key: PlatformCapability; label: string }> = [
  { key: 'tenants.view', label: 'View businesses' },
  { key: 'tenants.impersonate_readonly', label: 'Read-only impersonation' },
  { key: 'tenants.notes.write', label: 'Support notes' },
  { key: 'tenants.suspend', label: 'Suspend / reactivate tenants' },
  { key: 'billing.view', label: 'View billing & invoices' },
  { key: 'billing.manage', label: 'Manage subscriptions & offline invoices' },
  { key: 'billing.refund', label: 'Process refunds' },
  { key: 'billing.coupons', label: 'Manage coupons' },
  { key: 'platform_users.view', label: 'Manage platform users' },
  { key: 'audit_log.view', label: 'Audit logs' },
];

export function PlatformProfileView({ title = 'My profile' }: { title?: string }) {
  const router = useRouter();
  const { me, theme, setTheme, logout } = useMasterAuth();

  if (!me) {
    return null;
  }

  const user = me.platform_user;

  return (
    <MasterShell title={title}>
      <div className="grid gap-5 lg:grid-cols-2">
        <SurfaceCard className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--cd-text)]">{user.name}</h2>
              <p className="font-mono text-xs text-[var(--cd-text-muted)]">{user.email}</p>
            </div>
            <StatusPill tone="green">{user.role.replace('_', ' ')}</StatusPill>
          </div>
          <div className="grid gap-2 border-t border-[var(--cd-border)] pt-3 text-xs text-[var(--cd-text-muted)]">
            <div className="flex justify-between">
              <span>TOTP MFA</span>
              <span className="font-medium text-[var(--cd-text)]">
                {user.mfa_enabled ? 'Enabled' : 'Not configured'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Last login</span>
              <span className="font-mono text-[var(--cd-text)]">
                {user.last_login_at ? user.last_login_at.slice(0, 19).replace('T', ' ') : 'Now'}
              </span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="min-h-[40px] rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-xs font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
            >
              Switch to {theme === 'dark' ? 'light' : 'dark'} theme
            </button>
            <button
              type="button"
              onClick={() => void logout().then(() => router.replace('/login'))}
              className="min-h-[40px] rounded-md border border-[var(--cd-status-red-fg)] px-3 text-xs font-medium text-[var(--cd-status-red-fg)]"
            >
              Sign out
            </button>
          </div>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-[var(--cd-text)]">Granted role permissions</h2>
          <ul className="flex flex-col gap-2 text-xs">
            {CAPABILITY_BADGES.map((cap) => {
              const allowed = canPlatform(user.role, cap.key);
              return (
                <li key={cap.key} className="flex items-center justify-between gap-2 py-0.5">
                  <span className="text-[var(--cd-text-muted)]">{cap.label}</span>
                  <StatusPill tone={allowed ? 'green' : 'grey'}>
                    {allowed ? 'Permitted' : 'Restricted'}
                  </StatusPill>
                </li>
              );
            })}
          </ul>
        </SurfaceCard>
      </div>
    </MasterShell>
  );
}
