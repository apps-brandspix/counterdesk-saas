'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { PlatformRole } from '@counterdesk/contracts/permissions';
import { MasterShell } from '../master-shell';
import { useMasterAuth } from '../../lib/master-auth-context';
import { getMasterHomeRoute } from '../../lib/master-routing';

export function MasterWorkspaceGuard({
  expectedRole,
  workspaceLabel,
  children,
}: {
  expectedRole: PlatformRole;
  workspaceLabel: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { loading, me } = useMasterAuth();

  useEffect(() => {
    if (!loading && !me) {
      router.replace('/login');
    }
  }, [loading, me, router]);

  if (loading || !me) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
        Loading {workspaceLabel}...
      </div>
    );
  }

  if (me.platform_user.role !== expectedRole) {
    const homeHref = getMasterHomeRoute(me.platform_user.role);
    return (
      <MasterShell title="Access restricted">
        <div className="rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6">
          <h2 className="text-base font-semibold text-[var(--cd-text)]">Workspace restricted</h2>
          <p className="mt-1 text-sm text-[var(--cd-text-muted)]">
            This workspace is restricted to {workspaceLabel}. Your authenticated role is{' '}
            {me.platform_user.role}.
          </p>
          <div className="mt-4">
            <Link
              href={homeHref}
              className="inline-flex min-h-[44px] items-center rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-white hover:bg-[var(--cd-accent-hover)]"
            >
              Go to your workspace
            </Link>
          </div>
        </div>
      </MasterShell>
    );
  }

  return <>{children}</>;
}
