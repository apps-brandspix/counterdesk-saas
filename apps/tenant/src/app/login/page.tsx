'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, ShieldCheck, Store, Wrench } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { getHomeRouteForRole } from '../../lib/role-routing';
import { Button, ErrorBanner, Input, SurfaceCard } from '../../components/ui/primitives';

const OTP_LENGTH = 6;

type LoginAccountType = 'owner' | 'employee';

interface AccountCardConfig {
  id: string;
  title: string;
  description: string;
  cta: string;
  href: string;
  external?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  iconContainerClass: string;
}

const ACCOUNT_CARDS: AccountCardConfig[] = [
  {
    id: 'owner',
    title: 'Shop Owner',
    description: 'Manage your business, appointments, customers, employees and payments.',
    cta: 'Continue as Shop Owner',
    href: '/login?type=owner',
    icon: Store,
    iconContainerClass: 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]',
  },
  {
    id: 'employee',
    title: 'Employee / Technician',
    description: 'View assigned work, update service cards and manage your daily activities.',
    cta: 'Continue as Employee',
    href: '/login?type=employee',
    icon: Wrench,
    iconContainerClass: 'bg-[var(--cd-status-blue-bg)] text-[var(--cd-status-blue-fg)]',
  },
  {
    id: 'admin',
    title: 'Master Admin',
    description:
      'Manage businesses, platform users, subscriptions, plans and platform settings.',
    cta: 'Continue as Admin',
    href: '/admin/login',
    external: true,
    icon: ShieldCheck,
    iconContainerClass: 'bg-[var(--cd-status-grey-bg)] text-[var(--cd-status-grey-fg)]',
  },
];

function AccountSelectionWelcome() {
  const { me, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <main className="flex min-h-[100dvh] flex-col justify-center bg-[var(--cd-bg)] px-4 py-6 sm:px-6 lg:px-10">
      <div className="mx-auto w-full max-w-6xl">
        {me ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--cd-radius-lg)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-5 py-3.5 text-xs shadow-[var(--cd-shadow-card)]">
            <span className="text-[var(--cd-text)]">
              Signed in as <strong>{me.user.name}</strong> ({me.role}). Choose a card below to switch accounts or resume your workspace.
            </span>
            <div className="flex items-center gap-2">
              <Link
                href={getHomeRouteForRole(me.role)}
                className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--cd-accent)] px-4 font-medium text-[var(--cd-accent-fg)] hover:bg-[var(--cd-accent-hover)]"
              >
                Open {me.role} workspace
              </Link>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => {
                  setSigningOut(true);
                  void logout().finally(() => setSigningOut(false));
                }}
                className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--cd-border)] px-4 font-medium text-[var(--cd-text)] hover:bg-[var(--cd-surface-muted)]"
              >
                {signingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[0.92fr_1.35fr] lg:items-stretch">
          {/* Editorial Dark-Forest Brand Hero (inspired by 203307 + 202902) */}
          <header className="flex flex-col justify-between rounded-[28px] bg-[var(--cd-rail-bg)] p-6 text-[var(--cd-rail-fg)] shadow-[var(--cd-shadow-float)] sm:p-8 lg:p-10">
            <div>
              <div className="inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5">
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--cd-accent)] font-[family-name:var(--cd-font-display)] text-xs font-bold text-white"
                >
                  CD
                </span>
                <span className="font-[family-name:var(--cd-font-display)] text-sm font-bold tracking-tight text-white">
                  Counter Desk
                </span>
              </div>

              <h1 className="mt-6 font-[family-name:var(--cd-font-display)] text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
                Welcome to Counter Desk
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--cd-rail-muted)] sm:text-base">
                One platform. Everything your business needs.
              </p>
              <p className="mt-4 inline-flex items-center rounded-full bg-[var(--cd-accent)]/20 px-3.5 py-1.5 text-xs font-medium text-[#6ee7b7]">
                Choose how you want to sign in.
              </p>
            </div>

            <div className="mt-8 hidden flex-col gap-3 border-t border-white/10 pt-5 lg:flex">
              <div className="flex flex-wrap gap-2 text-[11px] font-medium text-[var(--cd-rail-muted)]">
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                  Mobile Repair
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                  Clinics
                </span>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                  Parlours &amp; Studios
                </span>
              </div>
              <p className="text-xs text-[var(--cd-rail-muted)]">
                14-day trial, no card needed.
              </p>
            </div>
          </header>

          {/* Right Panel: Account Selection Bento Cards */}
          <div className="flex flex-col justify-between gap-5">
            <section
              aria-label="Account sign-in options"
              className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2"
            >
              {ACCOUNT_CARDS.map((card, index) => {
                const Icon = card.icon;
                const ctaClasses =
                  'inline-flex min-h-[48px] w-full items-center justify-between gap-2 rounded-full bg-[var(--cd-accent)] pl-5 pr-2.5 py-2 text-sm font-medium text-[var(--cd-accent-fg)] transition-colors hover:bg-[var(--cd-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cd-surface)]';
                const spanClass =
                  index === 2 ? 'sm:col-span-2 lg:col-span-1 xl:col-span-2' : '';

                return (
                  <article
                    key={card.id}
                    className={`flex h-full flex-col justify-between rounded-[var(--cd-radius-lg)] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 shadow-[var(--cd-shadow-card)] transition-colors hover:border-[var(--cd-border-strong)] ${spanClass}`}
                  >
                    <div>
                      <div
                        className={`inline-flex h-12 w-12 items-center justify-center rounded-[16px] ${card.iconContainerClass}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <h2 className="mt-4 font-[family-name:var(--cd-font-display)] text-lg font-semibold text-[var(--cd-text)]">
                        {card.title}
                      </h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--cd-text-muted)]">
                        {card.description}
                      </p>
                    </div>

                    <div className="mt-6 pt-1">
                      {card.external ? (
                        <a href={card.href} className={ctaClasses}>
                          <span>{card.cta}</span>
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[var(--cd-accent)]">
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </a>
                      ) : (
                        <Link href={card.href} className={ctaClasses}>
                          <span>{card.cta}</span>
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[var(--cd-accent)]">
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>

            <footer className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--cd-radius-lg)] border border-[var(--cd-border)] bg-[var(--cd-surface-tinted)] px-5 py-3.5 text-xs text-[var(--cd-text-muted)]">
              <span>14-day trial, no card needed.</span>
              <span>
                New business?{' '}
                <Link
                  href="/setup"
                  className="font-semibold text-[var(--cd-accent-text)] underline underline-offset-2 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
                >
                  Create workspace
                </Link>
              </span>
            </footer>
          </div>
        </div>
      </div>
    </main>
  );
}

function TenantSignInForm({ accountType }: { accountType: LoginAccountType }) {
  const router = useRouter();
  const { me, logout, setSessionTokens } = useAuth();
  const [mode, setMode] = useState<'otp' | 'password'>('otp');

  // OTP state (phone-first)
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [resendSec, setResendSec] = useState(0);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Password state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendSec <= 0) {
      return;
    }
    const timer = window.setTimeout(() => setResendSec((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSec]);

  const destination =
    channel === 'sms'
      ? `${countryCode.startsWith('+') ? countryCode : `+${countryCode}`}${phoneDigits.replace(/\D/g, '')}`
      : emailInput.trim();

  const otpCode = otpDigits.join('');
  const isOwner = accountType === 'owner';

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/auth/otp/request', {
        method: 'POST',
        body: { channel, destination, purpose: 'login' },
      });
      setOtpSent(true);
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setResendSec(24);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.length !== OTP_LENGTH) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        needs_onboarding: boolean;
        access_token: string | null;
        refresh_token: string | null;
      }>('/api/v1/auth/otp/verify', {
        method: 'POST',
        body: { channel, destination, code: otpCode, purpose: 'login' },
      });

      if (res.needs_onboarding || !res.access_token || !res.refresh_token) {
        router.push('/setup');
        return;
      }
      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace(profile ? getHomeRouteForRole(profile.role) : '/overview');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        access_token: string;
        refresh_token: string;
        memberships: Array<{ tenant_id: string }>;
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier, password },
      });

      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      if (res.memberships.length > 1) {
        router.replace('/tenants');
      } else {
        router.replace(profile ? getHomeRouteForRole(profile.role) : '/overview');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpDigitChange = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < OTP_LENGTH - index; i += 1) {
        if (digitsOnly[i]) {
          next[index + i] = digitsOnly[i]!;
        }
      }
      setOtpDigits(next);
      const focusIdx = Math.min(OTP_LENGTH - 1, index + digitsOnly.length);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);
    if (digitsOnly && index < OTP_LENGTH - 1) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) {
      return;
    }
    e.preventDefault();
    const next = Array(OTP_LENGTH).fill('');
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i]!;
    }
    setOtpDigits(next);
    otpRefs.current[Math.min(OTP_LENGTH - 1, pasted.length - 1)]?.focus();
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
              Counter Desk
            </p>
          </div>
          <h2 className="mt-10 max-w-md font-[family-name:var(--cd-font-display)] text-4xl font-bold leading-tight text-white">
            {isOwner
              ? 'Run your front desk without missing a follow-up.'
              : 'Stay on top of assigned jobs and daily cards.'}
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-[var(--cd-rail-muted)]">
            {isOwner
              ? 'Appointments, customers, service cards, and click-to-chat WhatsApp reminders in one calm workspace.'
              : 'Update service card status, check today’s schedule, and coordinate with your shop team.'}
          </p>
        </div>
        <p className="text-xs text-[var(--cd-rail-muted)]">14-day trial, no card needed.</p>
      </section>

      <section className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md">
          <div className="mb-4">
            <Link
              href="/login"
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface)] hover:text-[var(--cd-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All sign-in options</span>
            </Link>
          </div>

          <div className="mb-6">
            <h1 className="font-[family-name:var(--cd-font-display)] text-2xl font-bold text-[var(--cd-text)]">
              {isOwner ? 'Shop Owner sign in' : 'Employee & Technician sign in'}
            </h1>
            <p className="mt-1 text-sm text-[var(--cd-text-muted)]">
              {isOwner
                ? '14-day trial, no card needed.'
                : 'Use the mobile number or email invited by your shop owner.'}
            </p>
            {me ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 py-2 text-xs">
                <span className="text-[var(--cd-text-muted)]">
                  Active session: <strong className="text-[var(--cd-text)]">{me.user.name}</strong> ({me.role})
                </span>
                <div className="flex items-center gap-2">
                  <Link
                    href={getHomeRouteForRole(me.role)}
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

          <SurfaceCard>
            {error ? (
              <div className="mb-4">
                <ErrorBanner message={error} />
              </div>
            ) : null}

            {mode === 'otp' ? (
              !otpSent ? (
                <form onSubmit={handleRequestOtp} className="flex flex-col gap-4">
                  {channel === 'sms' ? (
                    <div>
                      <label
                        htmlFor="otp-phone"
                        className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
                      >
                        Mobile number
                      </label>
                      <div className="flex gap-2">
                        <input
                          aria-label="Country code"
                          value={countryCode}
                          onChange={(e) => setCountryCode(e.target.value)}
                          className="min-h-[48px] w-20 rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-center font-mono text-sm"
                        />
                        <Input
                          id="otp-phone"
                          type="tel"
                          inputMode="tel"
                          required
                          placeholder="98765 43210"
                          value={phoneDigits}
                          onChange={(e) => setPhoneDigits(e.target.value)}
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="otp-email"
                        className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
                      >
                        Email address
                      </label>
                      <Input
                        id="otp-email"
                        type="email"
                        required
                        placeholder={isOwner ? 'owner@shop.in' : 'staff@shop.in'}
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                      />
                    </div>
                  )}

                  <Button type="submit" variant="primary" withArrow disabled={submitting}>
                    {submitting ? 'Sending OTP...' : 'Send OTP'}
                  </Button>

                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setChannel((c) => (c === 'sms' ? 'email' : 'sms'));
                        setError(null);
                      }}
                      className="font-medium text-[var(--cd-accent-text)] underline"
                    >
                      {channel === 'sms' ? 'Use email instead' : 'Use mobile number instead'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('password');
                        setError(null);
                      }}
                      className="text-[var(--cd-text-muted)] underline"
                    >
                      Sign in with password
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
                  <p className="text-xs text-[var(--cd-text-muted)]">
                    Enter the 6-digit code sent to <strong className="font-mono">{destination}</strong>.
                  </p>
                  <div className="flex justify-between gap-2" role="group" aria-label="6-digit OTP">
                    {otpDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          otpRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                        maxLength={6}
                        aria-label={`OTP digit ${idx + 1}`}
                        value={digit}
                        onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                        onPaste={idx === 0 ? handleOtpPaste : undefined}
                        className="h-12 w-12 min-h-[48px] rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] text-center font-mono text-lg font-semibold focus:border-[var(--cd-accent)] focus:outline-none"
                      />
                    ))}
                  </div>
                  <Button type="submit" variant="primary" withArrow disabled={submitting}>
                    {submitting ? 'Verifying...' : 'Verify & continue'}
                  </Button>
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpDigits(Array(OTP_LENGTH).fill(''));
                      }}
                      className="text-[var(--cd-text-muted)] underline"
                    >
                      Change {channel === 'sms' ? 'number' : 'email'}
                    </button>
                    {resendSec > 0 ? (
                      <span className="text-[var(--cd-text-muted)]">Resend in {resendSec}s</span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleRequestOtp}
                        className="font-medium text-[var(--cd-accent-text)] underline"
                      >
                        Resend OTP
                      </button>
                    )}
                  </div>
                </form>
              )
            ) : (
              <form onSubmit={handlePasswordLogin} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Phone or email
                  </label>
                  <Input
                    id="login-identifier"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Password
                  </label>
                  <Input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" withArrow disabled={submitting}>
                  {submitting ? 'Signing in...' : 'Sign in'}
                </Button>
                <div className="pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('otp');
                      setError(null);
                    }}
                    className="font-medium text-[var(--cd-accent-text)] underline"
                  >
                    Sign in with OTP instead
                  </button>
                </div>
              </form>
            )}
          </SurfaceCard>

          {isOwner ? (
            <p className="mt-4 text-center text-xs text-[var(--cd-text-muted)]">
              New business?{' '}
              <Link href="/setup" className="font-medium text-[var(--cd-accent-text)] underline">
                Create workspace
              </Link>
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}

function TenantLoginRouter() {
  const searchParams = useSearchParams();
  const rawType = searchParams.get('type');
  const accountType: LoginAccountType | null =
    rawType === 'owner' ? 'owner' : rawType === 'employee' ? 'employee' : null;

  if (!accountType) {
    return <AccountSelectionWelcome />;
  }

  return <TenantSignInForm accountType={accountType} />;
}

export default function TenantLoginPage() {
  return (
    <Suspense fallback={<AccountSelectionWelcome />}>
      <TenantLoginRouter />
    </Suspense>
  );
}
