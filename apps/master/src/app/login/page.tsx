'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import {
  CounterHeroPeekIllustration,
  Input,
  OverlapHeroCard,
  PillButton,
  SparkleDivider,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { getFriendlyMasterErrorMessage, masterRequest } from '../../lib/admin-api';
import { useMasterAuth } from '../../lib/master-auth-context';
import { getMasterHomeRoute, isSafeMasterNextPath } from '../../lib/master-routing';

function MasterLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { loading, wakingUp: authWakingUp, me, setSessionTokens } = useMasterAuth();
  const safeNext = isSafeMasterNextPath(searchParams.get('next'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');

  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [otpAuthUri, setOtpAuthUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && me) {
      router.replace(safeNext ?? getMasterHomeRoute(me.platform_user.role));
    }
  }, [loading, me, router, safeNext]);

  if (loading || me) {
    return (
      <div
        role="status"
        className="flex min-h-[100dvh] flex-col items-center justify-center gap-2 bg-[var(--cd-bg)] p-6 text-center text-sm text-[var(--cd-text-muted)]"
      >
        <span>
          {authWakingUp
            ? 'Waking up the server, please wait...'
            : me
              ? 'Redirecting to Master Console...'
              : 'Loading...'}
        </span>
      </div>
    );
  }

  const performLogin = async () => {
    setSubmitting(true);
    setWakingUp(false);
    setCanRetry(false);
    setError(null);
    try {
      const res = await masterRequest<{
        mfa_required: boolean;
        mfa_setup_required: boolean;
        access_token: string;
        refresh_token: string | null;
      }>('/admin/v1/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password, ...(totpCode ? { totp_code: totpCode } : {}) },
        onSlowStart: () => setWakingUp(true),
      });

      if (!res.mfa_required && res.refresh_token) {
        const profile = await setSessionTokens({
          accessToken: res.access_token,
          refreshToken: res.refresh_token,
        });
        router.replace(safeNext ?? getMasterHomeRoute(profile.platform_user.role));
        return;
      }

      setPendingToken(res.access_token);
      if (res.mfa_setup_required) {
        const setup = await masterRequest<{ secret: string; otpauth_uri: string }>(
          '/admin/v1/auth/mfa/setup',
          { method: 'POST', token: res.access_token, onSlowStart: () => setWakingUp(true) },
        );
        setSetupSecret(setup.secret);
        setOtpAuthUri(setup.otpauth_uri);
      }
    } catch (err: unknown) {
      const msg = getFriendlyMasterErrorMessage(err);
      setError(msg);
      if (msg.includes('wake up') || msg.includes('Unable to connect')) {
        setCanRetry(true);
      }
    } finally {
      setWakingUp(false);
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    await performLogin();
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingToken || submitting) {
      return;
    }
    setSubmitting(true);
    setWakingUp(false);
    setCanRetry(false);
    setError(null);
    try {
      const res = await masterRequest<{ access_token: string; refresh_token: string }>(
        '/admin/v1/auth/mfa/verify',
        {
          method: 'POST',
          token: pendingToken,
          body: { code: totpCode },
          onSlowStart: () => setWakingUp(true),
        },
      );
      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace(safeNext ?? getMasterHomeRoute(profile.platform_user.role));
    } catch (err: unknown) {
      setError(getFriendlyMasterErrorMessage(err));
    } finally {
      setWakingUp(false);
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-[100dvh] bg-[var(--cd-bg)] lg:grid-cols-2">
      {/* Ref 3 Burgundy + Blush Editorial Stage */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#5C0E1D] bg-[radial-gradient(circle_at_top_right,rgba(243,217,214,0.2),transparent_55%)] p-12 text-white lg:flex">
        <div>
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/10 px-4 py-2 backdrop-blur-md">
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#f7f7f7] p-1 shadow-xs"
            >
              <Image
                src="/counterdesk-mark.png"
                alt=""
                width={28}
                height={28}
                unoptimized
                className="h-full w-full object-contain"
              />
            </span>
            <p className="font-[family-name:var(--cd-font-display)] text-sm font-bold text-white">
              Counter Desk Master
            </p>
          </div>

          <div className="mt-10">
            <TiltedLabelTag tone="blush">Platform Governance</TiltedLabelTag>
            <h2 className="mt-4 max-w-md font-[family-name:var(--cd-font-display)] text-5xl font-extrabold leading-[1.02] text-white">
              Platform{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#F3D9D6]">
                operations
              </span>
              , billing &amp; health.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/80">
              Protected console for super-admin, support, and finance teams with mandatory TOTP
              multi-factor authentication.
            </p>
          </div>
        </div>

        {/* Tilted Editorial Mosaic + Overlapping Blush Card (Ref 3 + Ref 2) */}
        <div className="relative my-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-4 top-2 w-44 -rotate-6 rounded-[24px] bg-[#8B1A2E] p-3.5 text-white shadow-2xl"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#F3D9D6]">
              ✦ Audit Stream
            </span>
            <p className="mt-1 font-mono text-xs font-bold">100% signed</p>
          </div>
          <OverlapHeroCard
            tone="blush"
            className="relative z-10 mx-auto max-w-md"
            peekContent={
              <CounterHeroPeekIllustration variant="burgundy" className="h-36 w-52" />
            }
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#5C0E1D]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#8B1A2E]" aria-hidden="true" />
                TOTP MFA Enforced
              </span>
              <span className="rounded-full bg-[#8B1A2E] px-2.5 py-0.5 text-white">
                /admin/v1
              </span>
            </div>
            <p className="mt-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[#5C0E1D]">
              &ldquo;Every admin action audited.&rdquo;
            </p>
          </OverlapHeroCard>
        </div>

        <p className="text-xs text-white/70">
          Separate token realm · Zero tenant-secret overlap.
        </p>
      </section>

      <section className="flex flex-col items-center justify-center p-5 sm:p-10">
        <div className="cd-animate-in w-full max-w-md">
          {/* Mobile Ref 3 Burgundy + Blush Editorial Banner */}
          <div className="mb-5 rounded-[28px] bg-[#5C0E1D] p-5 text-white shadow-[var(--cd-shadow-float)] lg:hidden">
            <TiltedLabelTag tone="blush">Platform Governance</TiltedLabelTag>
            <p className="mt-2.5 font-[family-name:var(--cd-font-display)] text-xl font-extrabold leading-tight">
              Platform{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#F3D9D6]">
                operations
              </span>{' '}
              &amp; TOTP security
            </p>
          </div>
          <div className="mb-5">
            <a
              href="/login"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All sign-in options</span>
            </a>
          </div>

          <div className="rounded-[32px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-6 shadow-[var(--cd-shadow-float)] sm:p-8">
            <div className="mb-5 pb-2">
              <TiltedLabelTag tone="burgundy">Master Realm</TiltedLabelTag>
              <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-[var(--cd-text)]">
                Counter Desk{' '}
                <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-text)]">
                  Master
                </span>
              </h1>
              <p className="mt-1 text-xs text-[var(--cd-text-muted)]">
                Platform staff sign-in · TOTP MFA required
              </p>
            </div>

            <SparkleDivider className="mb-5" />

            {wakingUp ? (
              <div
                role="status"
                aria-live="polite"
                className="mb-4 rounded-[20px] border border-[var(--cd-status-amber-fg)]/30 bg-[var(--cd-status-amber-bg)] px-4 py-3 text-xs font-semibold text-[var(--cd-status-amber-fg)]"
              >
                Waking up the server, please wait... (First request can take up to 60 seconds.)
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[20px] border border-[var(--cd-status-red-fg)]/30 bg-[var(--cd-status-red-bg)] px-4 py-3 text-xs font-semibold text-[var(--cd-status-red-fg)]"
              >
                <span>{error}</span>
                {canRetry && !pendingToken ? (
                  <button
                    type="button"
                    onClick={() => void performLogin()}
                    className="rounded-full border border-[var(--cd-status-red-fg)]/40 px-3 py-1 text-xs font-bold underline"
                  >
                    Retry
                  </button>
                ) : null}
              </div>
            ) : null}

            {!pendingToken ? (
              <form onSubmit={handleLogin} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="master-email"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Staff email
                  </label>
                  <Input
                    id="master-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@counterdesk.local"
                  />
                </div>
                <div>
                  <label
                    htmlFor="master-password"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Password
                  </label>
                  <Input
                    id="master-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="master-totp"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Authenticator code (if MFA already enabled)
                  </label>
                  <Input
                    id="master-totp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="font-mono"
                  />
                </div>
                <PillButton
                  type="submit"
                  variant="burgundy"
                  withArrow
                  disabled={submitting}
                  className="w-full justify-between"
                >
                  {submitting ? (wakingUp ? 'Waking up server...' : 'Signing in...') : 'Sign in'}
                </PillButton>
              </form>
            ) : (
              <form onSubmit={handleVerifyMfa} className="flex flex-col gap-4">
                {setupSecret ? (
                  <div className="rounded-[22px] border border-[var(--cd-border)] bg-[var(--cd-surface-tinted)] p-4 text-xs">
                    <p className="font-bold text-[var(--cd-text)]">Configure authenticator app</p>
                    <p className="mt-1 text-[var(--cd-text-muted)]">
                      Add this secret key to Google Authenticator / 1Password:
                    </p>
                    <p className="mt-1.5 break-all font-mono font-semibold text-[var(--cd-text)]">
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
                  <label
                    htmlFor="master-totp-verify"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    6-digit TOTP code
                  </label>
                  <Input
                    id="master-totp-verify"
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
                <PillButton
                  type="submit"
                  variant="burgundy"
                  withArrow
                  disabled={submitting}
                  className="w-full justify-between"
                >
                  {submitting ? 'Verifying...' : 'Verify MFA'}
                </PillButton>
              </form>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

export default function MasterLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
          Loading...
        </div>
      }
    >
      <MasterLoginContent />
    </Suspense>
  );
}
