'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Input, SurfaceCard } from '@counterdesk/ui';
import { masterRequest } from '../../lib/admin-api';
import { useMasterAuth } from '../../lib/master-auth-context';
import { getMasterHomeRoute } from '../../lib/master-routing';

export default function MasterLoginPage() {
  const router = useRouter();
  const { me, logout, setSessionTokens } = useMasterAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');

  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [otpAuthUri, setOtpAuthUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await masterRequest<{
        mfa_required: boolean;
        mfa_setup_required: boolean;
        access_token: string;
        refresh_token: string | null;
      }>('/admin/v1/auth/login', {
        method: 'POST',
        body: { email, password, ...(totpCode ? { totp_code: totpCode } : {}) },
      });

      if (!res.mfa_required && res.refresh_token) {
        const profile = await setSessionTokens({
          accessToken: res.access_token,
          refreshToken: res.refresh_token,
        });
        router.replace(getMasterHomeRoute(profile.platform_user.role));
        return;
      }

      setPendingToken(res.access_token);
      if (res.mfa_setup_required) {
        const setup = await masterRequest<{ secret: string; otpauth_uri: string }>(
          '/admin/v1/auth/mfa/setup',
          { method: 'POST', token: res.access_token },
        );
        setSetupSecret(setup.secret);
        setOtpAuthUri(setup.otpauth_uri);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingToken) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await masterRequest<{ access_token: string; refresh_token: string }>(
        '/admin/v1/auth/mfa/verify',
        {
          method: 'POST',
          token: pendingToken,
          body: { code: totpCode },
        },
      );
      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace(getMasterHomeRoute(profile.platform_user.role));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid TOTP code');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-[100dvh] bg-[var(--cd-bg)] lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-[var(--cd-rail-bg)] p-12 text-[var(--cd-rail-fg)] lg:flex">
        <div>
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5">
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--cd-accent)] font-[family-name:var(--cd-font-display)] text-xs font-bold text-white"
            >
              CD
            </span>
            <p className="font-[family-name:var(--cd-font-display)] text-sm font-bold text-white">
              Counter Desk Master
            </p>
          </div>
          <h2 className="mt-10 max-w-md font-[family-name:var(--cd-font-display)] text-4xl font-bold leading-tight text-white">
            Platform operations, billing, and tenant health.
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-[var(--cd-rail-muted)]">
            Protected console for super-admin, support, and finance teams with mandatory TOTP multi-factor authentication.
          </p>
        </div>
        <p className="text-xs text-[var(--cd-rail-muted)]">Every administrative action is recorded in the audit log.</p>
      </section>

      <section className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md">
          <div className="mb-4">
            <a
              href="/login"
              className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface)] hover:text-[var(--cd-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
            >
              ← All sign-in options
            </a>
          </div>

          <SurfaceCard className="p-6 sm:p-7">
            <div className="mb-5 border-b border-[var(--cd-border)] pb-4">
              <h1 className="font-[family-name:var(--cd-font-display)] text-2xl font-bold text-[var(--cd-text)]">
                Counter Desk Master
              </h1>
              <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                Platform staff sign-in · TOTP MFA required
              </p>
              {me ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] px-3 py-2 text-xs">
                  <span className="text-[var(--cd-text)]">
                    Active: <strong>{me.platform_user.name}</strong> ({me.platform_user.role})
                  </span>
                  <div className="flex items-center gap-2">
                    <Link
                      href={getMasterHomeRoute(me.platform_user.role)}
                      className="font-medium text-[var(--cd-accent-text)] underline"
                    >
                      Open workspace
                    </Link>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="font-medium text-[var(--cd-text)] underline"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {error ? (
              <div
                role="alert"
                className="mb-4 rounded-[var(--cd-radius-md)] border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-3.5 py-2.5 text-xs text-[var(--cd-status-red-fg)]"
              >
                {error}
              </div>
            ) : null}

            {!pendingToken ? (
              <form onSubmit={handleLogin} className="flex flex-col gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]">
                    Staff email
                  </label>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@counterdesk.local"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]">
                    Password
                  </label>
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]">
                    Authenticator code (if MFA already enabled)
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="font-mono"
                  />
                </div>
                <Button type="submit" variant="primary" withArrow disabled={submitting}>
                  {submitting ? 'Signing in...' : 'Sign in'}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleVerifyMfa} className="flex flex-col gap-4">
                {setupSecret ? (
                  <div className="rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3.5 text-xs">
                    <p className="font-semibold text-[var(--cd-text)]">Configure authenticator app</p>
                    <p className="mt-1 text-[var(--cd-text-muted)]">
                      Add this secret key to Google Authenticator / 1Password:
                    </p>
                    <p className="mt-1 break-all font-mono font-semibold text-[var(--cd-text)]">
                      {setupSecret}
                    </p>
                    {otpAuthUri ? (
                      <p className="mt-1 break-all font-mono text-[10px] text-[var(--cd-text-muted)]">
                        {otpAuthUri}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]">
                    6-digit TOTP code
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="font-mono text-base tracking-widest"
                  />
                </div>
                <Button type="submit" variant="primary" withArrow disabled={submitting}>
                  {submitting ? 'Verifying...' : 'Verify MFA'}
                </Button>
              </form>
            )}
          </SurfaceCard>
        </div>
      </section>
    </main>
  );
}
