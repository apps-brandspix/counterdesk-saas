'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
    <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-4">
      <div className="w-full max-w-md rounded-lg border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6">
        <div className="mb-5 border-b border-[var(--cd-border)] pb-3">
          <div className="mb-2">
            <a
              href="/login"
              className="text-xs font-medium text-[var(--cd-text-muted)] underline hover:text-[var(--cd-text)]"
            >
              ← All sign-in options
            </a>
          </div>
          <h1 className="text-lg font-semibold text-[var(--cd-text)]">Counter Desk Master</h1>
          <p className="text-xs text-[var(--cd-text-muted)]">
            Platform staff sign-in · TOTP MFA required
          </p>
          {me ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] px-3 py-2 text-xs">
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
            className="mb-4 rounded-md border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-3 py-2 text-xs text-[var(--cd-status-red-fg)]"
          >
            {error}
          </div>
        ) : null}

        {!pendingToken ? (
          <form onSubmit={handleLogin} className="flex flex-col gap-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                Staff email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@counterdesk.local"
                className="min-h-[42px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[42px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                Authenticator code (if MFA already enabled)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="min-h-[42px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-white hover:bg-[var(--cd-accent-hover)] disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyMfa} className="flex flex-col gap-3.5">
            {setupSecret ? (
              <div className="rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-3 text-xs">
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
              <label className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]">
                6-digit TOTP code
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="min-h-[42px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-base tracking-widest"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] rounded-md bg-[var(--cd-accent)] px-4 text-sm font-medium text-white"
            >
              {submitting ? 'Verifying...' : 'Verify MFA'}
            </button>
          </form>
        )}
        <div className="mt-5 border-t border-[var(--cd-border)] pt-3 text-center">
          <a
            href="/login"
            className="inline-flex min-h-[44px] items-center text-xs font-medium text-[var(--cd-text-muted)] hover:text-[var(--cd-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
          >
            ← All sign-in options
          </a>
        </div>
      </div>
    </main>
  );
}
