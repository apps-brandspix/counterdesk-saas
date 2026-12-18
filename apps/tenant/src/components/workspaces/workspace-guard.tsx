'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { TenantRole } from '@counterdesk/contracts/permissions';
import { useAuth } from '../../lib/auth-context';
import { buildLoginRedirectUrl, getHomeRouteForRole } from '../../lib/role-routing';
import { ForbiddenState } from '../ui/primitives';

export function RoleWorkspaceGuard({
  expectedRole,
  workspaceLabel,
  children,
}: {
  expectedRole: TenantRole;
  workspaceLabel: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, wakingUp, me } = useAuth();

  useEffect(() => {
    if (!loading && !me) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      router.replace(buildLoginRedirectUrl(`${pathname}${search}`));
    }
  }, [loading, me, pathname, router]);

  if (loading || !me) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
        {wakingUp ? 'Waking up the server, please wait...' : 'Loading workspace...'}
      </div>
    );
  }

  if (me.role !== expectedRole) {
    const target = getHomeRouteForRole(me.role);
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6">
        <div className="w-full max-w-md space-y-4">
          <ForbiddenState
            message={`The ${workspaceLabel} is restricted to ${expectedRole} accounts. Your active role is ${me.role}.`}
          />
          <Link
            href={target}
            className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[var(--cd-accent)] px-5 text-sm font-medium text-[var(--cd-accent-fg)]"
          >
            Go to your workspace
          </Link>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
