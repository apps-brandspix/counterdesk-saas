'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Store, Wrench } from 'lucide-react';
import { Input, PillButton, SurfaceCard } from '@counterdesk/ui';
import { apiRequest, getFriendlyTenantErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { getHomeRouteForRole, isSafeNextPath } from '../../lib/role-routing';
import { ErrorBanner } from '../../components/ui/primitives';
import { OwnerAuthPortal, type OwnerPortalTab } from '../../components/auth/owner-auth-portal';
import {
  EmployeeAuthPortal,
  type EmployeePortalTab,
} from '../../components/auth/employee-auth-portal';

function AccountSelectionWithLogin({ nextPath }: { nextPath: string | null }) {
  const router = useRouter();
  const { setSessionTokens } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performLogin = async () => {
    setSubmitting(true);
    setWakingUp(false);
    setCanRetry(false);
    setError(null);
    try {
      const res = await apiRequest<{
        needs_onboarding?: boolean;
        access_token: string | null;
        refresh_token: string | null;
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), password },
        onSlowStart: () => setWakingUp(true),
      });

      if (res.needs_onboarding || !res.access_token || !res.refresh_token) {
        setError(
          'Your account does not have active shop access (it may be deactivated or not added to a shop yet). Contact your shop owner.',
        );
        return;
      }

      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace(nextPath ?? getHomeRouteForRole(profile.role));
    } catch (err: unknown) {
      const msg = getFriendlyTenantErrorMessage(err);
      setError(msg);
      if (msg.includes('wake up') || msg.includes('Unable to connect')) {
        setCanRetry(true);
      }
    } finally {
      setWakingUp(false);
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    await performLogin();
  };

  const ownerHref = nextPath
    ? `/login?type=owner&next=${encodeURIComponent(nextPath)}`
    : '/login?type=owner';
  const employeeHref = nextPath
    ? `/login?type=employee&next=${encodeURIComponent(nextPath)}`
    : '/login?type=employee';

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

        {wakingUp ? (
          <div
            role="status"
            aria-live="polite"
            className="rounded-[18px] border border-[var(--cd-status-amber-fg)]/30 bg-[var(--cd-status-amber-bg)] px-4 py-3 text-xs font-semibold text-[var(--cd-status-amber-fg)]"
          >
            Waking up the server, please wait... (First request can take up to 60 seconds.)
          </div>
        ) : null}

        {error ? (
          <ErrorBanner
            message={error}
            onRetry={canRetry ? () => void performLogin() : undefined}
          />
        ) : null}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div>
            <label
              htmlFor="shop-login-identifier"
              className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
            >
              Email or phone
            </label>
            <Input
              id="shop-login-identifier"
              type="text"
              autoComplete="username"
              required
              placeholder="owner@shop.in"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="shop-login-password"
              className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
            >
              Password
            </label>
            <Input
              id="shop-login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <PillButton
            type="submit"
            variant="orange"
            withArrow
            disabled={submitting}
            className="w-full justify-between"
          >
            {submitting ? (wakingUp ? 'Waking up server...' : 'Signing in...') : 'Sign in'}
          </PillButton>
        </form>

        <div className="grid gap-3 border-t border-[var(--cd-border)] pt-4">
          <Link
            href={ownerHref}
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
            href={employeeHref}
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

  return <AccountSelectionWithLogin nextPath={safeNext} />;
}

export default function TenantLoginPage() {
  return (
    <Suspense fallback={<AccountSelectionWithLogin nextPath={null} />}>
      <TenantLoginRouter />
    </Suspense>
  );
}
