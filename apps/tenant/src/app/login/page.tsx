'use client';

import React, { Suspense, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronRight, Store, Wrench } from 'lucide-react';
import { ServiceCardLogo } from '@counterdesk/ui';
import { useAuth } from '../../lib/auth-context';
import { getHomeRouteForRole, isSafeNextPath } from '../../lib/role-routing';
import { OwnerAuthPortal, type OwnerPortalTab } from '../../components/auth/owner-auth-portal';
import {
  EmployeeAuthPortal,
  type EmployeePortalTab,
} from '../../components/auth/employee-auth-portal';
import { LoginHeroBackdrop } from './login-hero-illustration';
import styles from './login.module.css';

function AccountSelectionSimple({ nextPath }: { nextPath: string | null }) {
  const router = useRouter();

  const ownerHref = nextPath
    ? `/login?type=owner&next=${encodeURIComponent(nextPath)}`
    : '/login?type=owner';
  const employeeHref = nextPath
    ? `/login?type=employee&next=${encodeURIComponent(nextPath)}`
    : '/login?type=employee';

  return (
    <main className="flex min-h-[100dvh] flex-col bg-[var(--cd-bg)] text-[var(--cd-text)] min-[600px]:items-center min-[600px]:justify-center min-[600px]:px-6 min-[600px]:py-8">
      <div className="flex w-full flex-1 flex-col min-[600px]:max-w-[560px] min-[600px]:flex-none min-[600px]:overflow-hidden min-[600px]:rounded-[32px] min-[600px]:border min-[600px]:border-[var(--cd-border)] min-[600px]:bg-[var(--cd-surface)] min-[600px]:shadow-[0_20px_48px_-18px_rgba(74,48,28,0.16),0_4px_12px_-4px_rgba(74,48,28,0.08)] lg:grid lg:h-[600px] lg:max-w-[960px] lg:grid-cols-2">
        <section
          aria-label="ServiceCard by BrandsPix overview"
          className="relative flex h-[43dvh] min-h-[260px] items-center justify-center overflow-hidden bg-[var(--cd-orange)] px-6 pt-6 pb-12 min-[600px]:h-[290px] min-[600px]:px-8 min-[600px]:pt-7 lg:h-full lg:min-h-0 lg:p-10"
        >
          <LoginHeroBackdrop className="pointer-events-none absolute inset-0 h-full w-full" />

          <div className="relative z-10 flex w-full max-w-[270px] flex-col items-center justify-center gap-3 rounded-[24px] bg-white px-6 py-5 text-center shadow-[0_16px_36px_-12px_rgba(154,46,4,0.3)] min-[600px]:max-w-[300px] lg:max-w-[340px] lg:rounded-[28px] lg:px-8 lg:py-7">
            <ServiceCardLogo size="lg" tone="light" align="left" />
            <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-[#ECE7DF] pt-2.5 text-[11px] font-semibold text-[#5C665E]">
              <span>Repair</span>
              <span aria-hidden="true">·</span>
              <span>Clinics</span>
              <span aria-hidden="true">·</span>
              <span>Parlours</span>
              <span aria-hidden="true">·</span>
              <span>More</span>
            </div>
          </div>
        </section>

        <section
          className={`relative z-20 -mt-7 flex flex-1 flex-col rounded-t-[32px] bg-[var(--cd-surface)] px-5 pt-6 text-[var(--cd-text)] shadow-[0_-8px_24px_-12px_rgba(74,48,28,0.14)] min-[600px]:px-8 min-[600px]:pt-8 min-[600px]:pb-7 lg:mt-0 lg:justify-center lg:rounded-none lg:px-10 lg:py-10 lg:shadow-none ${styles.sheetSafeBottom}`}
        >
          <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col gap-3.5 min-[600px]:gap-4 lg:flex-none lg:gap-5">
            <header className="space-y-1">
              <h1 className="font-[family-name:var(--cd-font-display)] text-[28px] font-extrabold leading-none tracking-tight text-[var(--cd-text)] sm:text-[32px]">
                ServiceCard
                <span className="mt-1 block font-[family-name:var(--cd-font-sans)] text-xs font-medium tracking-wide text-[var(--cd-text-muted)]">
                  by BrandsPix
                </span>
              </h1>
              <p className="pt-1 text-sm leading-relaxed text-[var(--cd-text-muted)]">
                Appointments, customers, and service cards for your shop.
              </p>
            </header>

            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => router.push(ownerHref)}
                aria-label="Continue as Shop Owner — Manage shop, team, appointments, and cards"
                className="group flex min-h-[76px] w-full items-center justify-between gap-4 rounded-[20px] border border-[var(--cd-border)] bg-[var(--cd-surface-tinted)] px-5 py-3.5 text-left shadow-[var(--cd-shadow-card)] transition-[transform,box-shadow,border-color] duration-[180ms] ease-out hover:-translate-y-0.5 hover:border-[var(--cd-accent)] hover:shadow-[0_14px_28px_-12px_rgba(74,48,28,0.2),0_4px_10px_-2px_rgba(74,48,28,0.08)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cd-surface)] motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 sm:min-h-[82px] sm:py-[18px]"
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
                  className="h-5 w-5 shrink-0 text-[var(--cd-accent-text)] transition-transform duration-[180ms] ease-out group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:group-hover:translate-x-0"
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={() => router.push(employeeHref)}
                aria-label="Continue as Employee — Staff and technician workspace sign in"
                className="group flex min-h-[76px] w-full items-center justify-between gap-4 rounded-[20px] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-5 py-3.5 text-left shadow-[var(--cd-shadow-card)] transition-[transform,box-shadow,border-color] duration-[180ms] ease-out hover:-translate-y-0.5 hover:border-[var(--cd-accent)] hover:shadow-[0_14px_28px_-12px_rgba(74,48,28,0.2),0_4px_10px_-2px_rgba(74,48,28,0.08)] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cd-surface)] motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 sm:min-h-[82px] sm:py-[18px]"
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
                  className="h-5 w-5 shrink-0 text-[var(--cd-text-muted)] transition-[transform,color] duration-[180ms] ease-out group-hover:translate-x-0.5 group-hover:text-[var(--cd-accent-text)] motion-reduce:transition-none motion-reduce:duration-0 motion-reduce:group-hover:translate-x-0"
                  aria-hidden="true"
                />
              </button>
            </div>

            <p className="text-center text-xs leading-relaxed text-[var(--cd-text-muted)]">
              Pick how you work in the shop. You can sign in on the next step.
            </p>

            <div className="border-t border-[var(--cd-border)] pt-2.5 text-center text-xs text-[var(--cd-text-muted)] sm:pt-3 sm:text-sm">
              New business?{' '}
              <Link
                href="/setup"
                className="inline-flex min-h-[44px] items-center font-semibold text-[var(--cd-orange-text)] underline underline-offset-2 focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cd-surface)]"
              >
                Create workspace
              </Link>
            </div>

            <footer className="mt-auto pt-1 text-center text-xs text-[var(--cd-text-muted)] lg:mt-0">
              ServiceCard by BrandsPix · 2027
            </footer>
          </div>
        </section>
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
