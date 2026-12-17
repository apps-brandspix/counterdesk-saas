'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Store, Wrench } from 'lucide-react';
import { SurfaceCard } from '@counterdesk/ui';
import { OwnerAuthPortal, type OwnerPortalTab } from '../../components/auth/owner-auth-portal';
import {
  EmployeeAuthPortal,
  type EmployeePortalTab,
} from '../../components/auth/employee-auth-portal';

function AccountSelectionSimple() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] px-4 py-10 text-[var(--cd-text)]">
      <SurfaceCard className="w-full max-w-md space-y-6 p-6 sm:p-8">
        <div>
          <span className="font-[family-name:var(--cd-font-display)] text-2xl font-extrabold tracking-tight text-[var(--cd-text)]">
            Counter Desk
          </span>
          <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">
            Appointments, customers, and service cards for your shop.
          </p>
        </div>

        <div className="grid gap-3">
          <Link
            href="/login?type=owner"
            className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-[var(--cd-border)] bg-[var(--cd-surface-tinted)] px-4 py-3 text-left transition-colors hover:border-[var(--cd-accent)]"
          >
            <Store className="h-5 w-5 shrink-0 text-[var(--cd-accent-text)]" aria-hidden="true" />
            <div>
              <div className="text-sm font-bold text-[var(--cd-text)]">Continue as Shop Owner</div>
              <div className="text-xs text-[var(--cd-text-muted)]">
                Manage shop, team, appointments, and cards
              </div>
            </div>
          </Link>

          <Link
            href="/login?type=employee"
            className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 py-3 text-left transition-colors hover:border-[var(--cd-accent)]"
          >
            <Wrench className="h-5 w-5 shrink-0 text-[var(--cd-text-muted)]" aria-hidden="true" />
            <div>
              <div className="text-sm font-bold text-[var(--cd-text)]">Continue as Employee</div>
              <div className="text-xs text-[var(--cd-text-muted)]">
                Staff and technician workspace sign in
              </div>
            </div>
          </Link>
        </div>

        <div className="border-t border-[var(--cd-border)] pt-4 text-center text-xs text-[var(--cd-text-muted)]">
          New business?{' '}
          <Link
            href="/setup"
            className="font-semibold text-[var(--cd-accent-text)] underline underline-offset-2"
          >
            Create workspace
          </Link>
        </div>
      </SurfaceCard>
    </div>
  );
}

function TenantLoginRouter() {
  const searchParams = useSearchParams();
  const rawType = searchParams.get('type');
  const rawMode = searchParams.get('mode');

  if (rawType === 'owner') {
    const ownerTab: OwnerPortalTab =
      rawMode === 'create' ? 'create' : rawMode === 'forgot' ? 'forgot' : 'login';
    return <OwnerAuthPortal initialTab={ownerTab} />;
  }

  if (rawType === 'employee') {
    const empTab: EmployeePortalTab =
      rawMode === 'register' ? 'register' : rawMode === 'forgot' ? 'forgot' : 'login';
    return <EmployeeAuthPortal initialTab={empTab} />;
  }

  return <AccountSelectionSimple />;
}

export default function TenantLoginPage() {
  return (
    <Suspense fallback={<AccountSelectionSimple />}>
      <TenantLoginRouter />
    </Suspense>
  );
}
