'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { canPlatform, type PlatformCapability } from '@counterdesk/contracts/permissions';
import { Avatar, Button, StatusPill, SurfaceCard } from '@counterdesk/ui';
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
        <SurfaceCard tone="dark" className="flex flex-col gap-4 p-6">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <Avatar name={user.name} />
              <div>
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-white">
                  {user.name}
                </h2>
                <p className="font-mono text-xs text-white/70">{user.email}</p>
              </div>
            </div>
            <StatusPill tone="green">{user.role.replace('_', ' ')}</StatusPill>
          </div>
          <div className="grid gap-2 border-t border-white/10 pt-3 text-xs text-white/70">
            <div className="flex justify-between">
              <span>TOTP MFA</span>
              <span className="font-semibold text-white">
                {user.mfa_enabled ? 'Enabled' : 'Not configured'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Last login</span>
              <span className="font-mono text-white">
                {user.last_login_at ? user.last_login_at.slice(0, 19).replace('T', ' ') : 'Now'}
              </span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="min-h-[44px] rounded-full border border-white/20 bg-white/10 px-4 text-xs font-medium text-white hover:bg-white/15"
            >
              Switch to {theme === 'dark' ? 'light' : 'dark'} theme
            </button>
            <Button
              type="button"
              variant="danger"
              onClick={() => void logout().then(() => router.replace('/login'))}
              className="min-h-[44px] px-4 text-xs"
            >
              Sign out
            </Button>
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
