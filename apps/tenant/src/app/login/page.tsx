'use client';

import React, { Suspense, useEffect } from 'react';
import Image from 'next/image';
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
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-[var(--cd-bg)] px-4 py-10 text-[var(--cd-text)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 right-[-10%] h-[520px] w-[520px] rounded-full opacity-75 sm:right-[4%] sm:h-[640px] sm:w-[640px]"
        style={{
          background:
            'radial-gradient(circle, rgba(210, 128, 76, 0.11) 0%, rgba(210, 128, 76, 0.03) 48%, transparent 72%)',
        }}
      />

      <div className="relative z-10 flex w-full max-w-[540px] flex-col items-center">
        <SurfaceCard className="w-full space-y-6 border border-[var(--cd-border)] p-6 shadow-[0_18px_40px_-18px_rgba(74,48,28,0.14),0_2px_8px_-2px_rgba(74,48,28,0.06)] sm:p-8">
          <div className="flex flex-col items-center space-y-3.5 text-center">
            <h1 className="sr-only">Counter Desk</h1>
            <div className="w-full max-w-[300px] sm:max-w-[340px] dark:rounded-2xl dark:bg-[#f7f7f7] dark:p-3.5">
              <Image
                src="/counterdesk-logo.png"
                alt="Counter Desk — Business Management Platform for Repair, Clinics, Parlours, and More"
                width={1062}
                height={740}
                priority
                unoptimized
                className="h-auto w-full select-none object-contain"
              />
            </div>
            <p className="max-w-sm text-sm text-[var(--cd-text-muted)]">
              Appointments, customers, and service cards for your shop.
            </p>
          </div>

          <div className="grid gap-3.5">
            <button
              type="button"
              onClick={() => router.push(ownerHref)}
              aria-label="Continue as Shop Owner — Manage shop, team, appointments, and cards"
              className="group flex min-h-[80px] w-full items-center justify-between gap-4 rounded-[22px] border border-[var(--cd-border)] bg-[var(--cd-surface-tinted)] p-4 text-left shadow-[var(--cd-shadow-card)] transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-[var(--cd-accent)] hover:shadow-[0_10px_24px_-12px_rgba(74,48,28,0.18),0_2px_6px_-2px_rgba(74,48,28,0.08)] active:translate-y-0 active:scale-[0.995] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cd-surface)] motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 sm:p-5"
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
                className="h-5 w-5 shrink-0 text-[var(--cd-accent-text)] transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:group-hover:translate-x-0"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => router.push(employeeHref)}
              aria-label="Continue as Employee — Staff and technician workspace sign in"
              className="group flex min-h-[80px] w-full items-center justify-between gap-4 rounded-[22px] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 text-left shadow-[var(--cd-shadow-card)] transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-[var(--cd-accent)] hover:shadow-[0_10px_24px_-12px_rgba(74,48,28,0.18),0_2px_6px_-2px_rgba(74,48,28,0.08)] active:translate-y-0 active:scale-[0.995] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cd-surface)] motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 sm:p-5"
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
                className="h-5 w-5 shrink-0 text-[var(--cd-text-muted)] transition-[transform,color] duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-[var(--cd-accent-text)] motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:group-hover:translate-x-0"
                aria-hidden="true"
              />
            </button>
          </div>

          <p className="text-center text-xs text-[var(--cd-text-muted)]">
            Pick how you work in the shop. You can sign in on the next step.
          </p>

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

        <footer className="mt-5 text-center text-xs text-[var(--cd-text-muted)]">
          Counter Desk · BrandsPix · 2026
        </footer>
      </div>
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
