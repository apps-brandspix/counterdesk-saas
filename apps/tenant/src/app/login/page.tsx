'use client';

import React, { Suspense, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronRight, Store, Wrench } from 'lucide-react';
import { SurfaceCard } from '@counterdesk/ui';
import { useAuth } from '../../lib/auth-context';
import { getHomeRouteForRole, isSafeNextPath } from '../../lib/role-routing';
import { OwnerAuthPortal, type OwnerPortalTab } from '../../components/auth/owner-auth-portal';
import {
  EmployeeAuthPortal,
  type EmployeePortalTab,
} from '../../components/auth/employee-auth-portal';

function AccountSelectionSimple({ nextPath }: { nextPath: string | null }) {
  const router = useRouter();

  const ownerHref = nextPath
    ? `/login?type=owner&next=${encodeURIComponent(nextPath)}`
    : '/login?type=owner';
  const employeeHref = nextPath
    ? `/login?type=employee&next=${encodeURIComponent(nextPath)}`
    : '/login?type=employee';

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] px-4 py-10 text-[var(--cd-text)]">
      <SurfaceCard className="w-full max-w-[560px] space-y-6 p-6 sm:p-8">
        <div>
          <h1 className="font-[family-name:var(--cd-font-display)] text-2xl font-extrabold tracking-tight text-[var(--cd-text)] sm:text-3xl">
            Counter Desk
          </h1>
          <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">
            Appointments, customers, and service cards for your shop.
          </p>
        </div>

        <div className="grid gap-3.5">
          <button
            type="button"
            onClick={() => router.push(ownerHref)}
            aria-label="Continue as Shop Owner — Manage shop, team, appointments, and cards"
            className="group flex min-h-[80px] w-full items-center justify-between gap-4 rounded-[22px] border border-[var(--cd-border)] bg-[var(--cd-surface-tinted)] p-4 text-left shadow-[var(--cd-shadow-card)] transition-all hover:-translate-y-0.5 hover:border-[var(--cd-accent)] hover:shadow-[var(--cd-shadow-float)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 sm:p-5"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--cd-surface)] text-[var(--cd-accent-text)] shadow-xs">
                <Store className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--cd-text)] sm:text-base">
                  Continue as Shop Owner
                </div>
                <div className="mt-0.5 text-xs text-[var(--cd-text-muted)] sm:text-sm">
                  Manage shop, team, appointments, and cards
                </div>
              </div>
            </div>
            <ChevronRight
              className="h-5 w-5 shrink-0 text-[var(--cd-accent-text)] transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => router.push(employeeHref)}
            aria-label="Continue as Employee — Staff and technician workspace sign in"
            className="group flex min-h-[80px] w-full items-center justify-between gap-4 rounded-[22px] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 text-left shadow-[var(--cd-shadow-card)] transition-all hover:-translate-y-0.5 hover:border-[var(--cd-accent)] hover:shadow-[var(--cd-shadow-float)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 sm:p-5"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]">
                <Wrench className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--cd-text)] sm:text-base">
                  Continue as Employee
                </div>
                <div className="mt-0.5 text-xs text-[var(--cd-text-muted)] sm:text-sm">
                  Staff and technician workspace sign in
                </div>
              </div>
            </div>
            <ChevronRight
              className="h-5 w-5 shrink-0 text-[var(--cd-text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--cd-accent-text)]"
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="border-t border-[var(--cd-border)] pt-4 text-center text-xs text-[var(--cd-text-muted)] sm:text-sm">
          New business?{' '}
          <Link
            href="/setup"
            className="inline-flex min-h-[44px] items-center font-semibold text-[var(--cd-orange-text)] underline underline-offset-2 focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            Create workspace
          </Link>
        </div>
      </SurfaceCard>
    </main>
  );
}

function TenantLoginRouter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { loading, wakingUp, me } = useAuth();
  const rawType = searchParams.get('type');
  const rawMode = searchParams.get('mode');
  const safeNext = isSafeNextPath(searchParams.get('next'));

  useEffect(() => {
    if (!loading && me) {
      router.replace(safeNext ?? getHomeRouteForRole(me.role));
    }
  }, [loading, me, router, safeNext]);

  if (loading || me) {
    return (
      <div
        role="status"
        className="flex min-h-[100dvh] flex-col items-center justify-center gap-2 bg-[var(--cd-bg)] p-6 text-center text-sm text-[var(--cd-text-muted)]"
      >
        <span>
          {wakingUp
            ? 'Waking up the server, please wait...'
            : me
              ? 'Redirecting to your workspace...'
              : 'Loading...'}
        </span>
      </div>
    );
  }

  if (rawType === 'owner') {
    const ownerTab: OwnerPortalTab = rawMode === 'create' ? 'create' : 'login';
    return <OwnerAuthPortal initialTab={ownerTab} nextPath={safeNext} />;
  }

  if (rawType === 'employee') {
    const empTab: EmployeePortalTab = rawMode === 'register' ? 'register' : 'login';
    return <EmployeeAuthPortal initialTab={empTab} nextPath={safeNext} />;
  }

  return <AccountSelectionSimple nextPath={safeNext} />;
}

export default function TenantLoginPage() {
  return (
    <Suspense fallback={<AccountSelectionSimple nextPath={null} />}>
      <TenantLoginRouter />
    </Suspense>
  );
}
