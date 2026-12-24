'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import QRCode from 'qrcode';
import { ArrowLeft, Check, Copy, KeyRound, ShieldCheck } from 'lucide-react';
import {
  CounterHeroPeekIllustration,
  Input,
  OverlapHeroCard,
  PillButton,
  ServiceCardLogo,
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
  const [recoveryCode, setRecoveryCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);

  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secretCopied, setSecretCopied] = useState(false);

  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [pendingSession, setPendingSession] = useState<{
    accessToken: string;
    refreshToken: string;
    homeRoute: string;
  } | null>(null);
  const [codesSaved, setCodesSaved] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && me && !recoveryCodes) {
      router.replace(safeNext ?? getMasterHomeRoute(me.platform_user.role));
    }
  }, [loading, me, recoveryCodes, router, safeNext]);

  if (loading || (me && !recoveryCodes)) {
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
        body: {
          email: email.trim(),
          password,
          ...(totpCode.trim() ? { totp_code: totpCode.trim() } : {}),
        },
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
      setTotpCode('');
      setRecoveryCode('');
      setUseRecovery(false);

      if (res.mfa_setup_required) {
        const setup = await masterRequest<{ secret: string; otpauth_uri: string }>(
          '/admin/v1/auth/mfa/setup',
          { method: 'POST', token: res.access_token, onSlowStart: () => setWakingUp(true) },
        );
        setSetupSecret(setup.secret);
        try {
          const dataUrl = await QRCode.toDataURL(setup.otpauth_uri, {
            width: 200,
            margin: 2,
            color: { dark: '#1D1F1E', light: '#FFFFFF' },
          });
          setQrDataUrl(dataUrl);
        } catch {
          setQrDataUrl(null);
        }
      } else {
        setSetupSecret(null);
        setQrDataUrl(null);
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
      const body = useRecovery
        ? { recovery_code: recoveryCode.trim() }
        : { code: totpCode.trim() };

      const res = await masterRequest<{
        access_token: string;
        refresh_token: string;
        recovery_codes?: string[];
      }>('/admin/v1/auth/mfa/verify', {
        method: 'POST',
        token: pendingToken,
        body,
        onSlowStart: () => setWakingUp(true),
      });

      if (res.recovery_codes && res.recovery_codes.length > 0) {
        setRecoveryCodes(res.recovery_codes);
        setPendingSession({
          accessToken: res.access_token,
          refreshToken: res.refresh_token,
          homeRoute: safeNext ?? '/overview',
        });
        return;
      }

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

  const handleFinishRecoveryCodes = async () => {
    if (!pendingSession || !codesSaved) return;
    setSubmitting(true);
    try {
      const profile = await setSessionTokens({
        accessToken: pendingSession.accessToken,
        refreshToken: pendingSession.refreshToken,
      });
      const dest = safeNext ?? getMasterHomeRoute(profile.platform_user.role);
      setRecoveryCodes(null);
      router.replace(dest);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-[100dvh] bg-[var(--cd-bg)] lg:grid-cols-2">
      {/* Ref 3 Burgundy + Blush Editorial Stage */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#5C0E1D] bg-[radial-gradient(circle_at_top_right,rgba(243,217,214,0.2),transparent_55%)] p-12 text-white lg:flex">
        <div>
          <div className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-4 py-2 backdrop-blur-md">
            <ServiceCardLogo size="sm" tone="burgundy" realm="Master" />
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

        <div className="my-6">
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

          {pendingToken && !recoveryCodes ? (
            <div className="mb-5">
              <button
                type="button"
                onClick={() => {
                  setPendingToken(null);
                  setSetupSecret(null);
                  setQrDataUrl(null);
                  setError(null);
                }}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to sign in</span>
              </button>
            </div>
          ) : null}

          <div className="rounded-[32px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-6 shadow-[var(--cd-shadow-float)] sm:p-8">
            <div className="mb-5 pb-2">
              <TiltedLabelTag tone="burgundy">Master Realm</TiltedLabelTag>
              <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-[var(--cd-text)]">
                ServiceCard{' '}
                <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-text)]">
                  Master
                </span>
                <span className="mt-1 block font-[family-name:var(--cd-font-sans)] text-xs font-medium tracking-wide text-[var(--cd-text-muted)]">
                  by BrandsPix
                </span>
              </h1>
              <p className="mt-1.5 text-xs text-[var(--cd-text-muted)]">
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

            {recoveryCodes ? (
              <div className="flex flex-col gap-4">
                <div className="rounded-[22px] border border-[var(--cd-status-amber-fg)]/35 bg-[var(--cd-status-amber-bg)] p-4 text-xs text-[var(--cd-status-amber-fg)]">
                  <p className="font-bold">Save your 8 one-time recovery codes</p>
                  <p className="mt-1">
                    Each code can be used once if you lose your authenticator app. They will not be
                    shown again.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-[20px] border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-4 font-mono text-xs font-bold text-[var(--cd-text)]">
                  {recoveryCodes.map((c) => (
                    <div key={c} className="rounded-lg bg-[var(--cd-surface)] px-2.5 py-1.5 text-center">
                      {c}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(recoveryCodes.join('\n'));
                    setCodesCopied(true);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-semibold text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
                >
                  {codesCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {codesCopied ? 'Copied all codes' : 'Copy all recovery codes'}
                </button>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--cd-text)]">
                  <input
                    type="checkbox"
                    checked={codesSaved}
                    onChange={(e) => setCodesSaved(e.target.checked)}
                    className="h-4 w-4 accent-[var(--cd-burgundy)]"
                  />
                  <span>I have saved these 8 recovery codes in a safe place.</span>
                </label>

                <PillButton
                  type="button"
                  variant="burgundy"
                  withArrow
                  disabled={!codesSaved || submitting}
                  onClick={() => void handleFinishRecoveryCodes()}
                  className="w-full justify-between"
                >
                  {submitting ? 'Entering console...' : 'Continue to Master Console'}
                </PillButton>
              </div>
            ) : !pendingToken ? (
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
                    placeholder="admin@servicecard.app"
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
                    Authenticator code (optional on step 1)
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
                    <p className="font-bold text-[var(--cd-text)]">
                      Scan QR code with your authenticator app
                    </p>
                    <p className="mt-1 text-[var(--cd-text-muted)]">
                      Use Google Authenticator, Authy, or 1Password, then enter the 6-digit code
                      below.
                    </p>
                    {qrDataUrl ? (
                      <div className="mt-3 flex justify-center">
                        <img
                          src={qrDataUrl}
                          alt="TOTP authenticator QR code"
                          width={180}
                          height={180}
                          className="rounded-xl border border-[var(--cd-border)] bg-white p-2"
                        />
                      </div>
                    ) : null}
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-2">
                      <span className="truncate font-mono font-semibold text-[var(--cd-text)]">
                        {setupSecret}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(setupSecret);
                          setSecretCopied(true);
                        }}
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-[var(--cd-accent-text)]"
                      >
                        {secretCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {secretCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                ) : null}

                {!useRecovery ? (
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
                ) : (
                  <div>
                    <label
                      htmlFor="master-recovery-verify"
                      className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                    >
                      One-time recovery code
                    </label>
                    <Input
                      id="master-recovery-verify"
                      type="text"
                      required
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder="XXXX-XXXX"
                      className="font-mono text-base uppercase tracking-widest"
                    />
                  </div>
                )}

                <PillButton
                  type="submit"
                  variant="burgundy"
                  withArrow
                  disabled={submitting}
                  className="w-full justify-between"
                >
                  {submitting ? 'Verifying...' : 'Verify MFA'}
                </PillButton>

                {!setupSecret ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUseRecovery((v) => !v);
                      setError(null);
                    }}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 text-xs font-semibold text-[var(--cd-accent-text)] underline"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {useRecovery ? 'Use 6-digit authenticator code' : 'Use a recovery code instead'}
                  </button>
                ) : null}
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
