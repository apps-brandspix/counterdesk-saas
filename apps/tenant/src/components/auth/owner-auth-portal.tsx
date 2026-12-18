'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, CheckCircle2, MessageCircle, Plus } from 'lucide-react';
import {
  CounterHeroPeekIllustration,
  GlassChip,
  OverlapHeroCard,
  PillButton,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { apiRequest, getFriendlyTenantErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { getHomeRouteForRole } from '../../lib/role-routing';
import { ErrorBanner, Input } from '../ui/primitives';
import { OTP_LENGTH, OtpSixDigitInput } from './otp-recovery-panel';

export type OwnerPortalTab = 'login' | 'create';

export const BUSINESS_PRESET_OPTIONS = [
  { key: 'repair', label: 'Repair Shop', sub: 'Repair cards, technician, warranty' },
  { key: 'clinic', label: 'Clinic / Hospital', sub: 'Patient cards, doctor, visits' },
  { key: 'parlour', label: 'Beauty Parlour', sub: 'Service cards, stylist, visits' },
  { key: 'other', label: 'Other Business', sub: 'Service cards, staff, warranty' },
] as const;

export function CreateWorkspaceForm({
  onSuccessRedirect,
  compact = false,
}: {
  onSuccessRedirect?: () => void;
  compact?: boolean;
}) {
  const router = useRouter();
  const { setSessionTokens } = useAuth();
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tenant-create-${Date.now()}`,
  );

  const [businessName, setBusinessName] = useState('');
  const [businessTypeKey, setBusinessTypeKey] = useState('repair');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [countryCode, setCountryCode] = useState('91');
  const [currency, setCurrency] = useState('INR');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!phone.trim() && !email.trim()) {
      setError('Enter a phone number or email address for the Shop Owner account.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ access_token: string; refresh_token: string }>(
        '/api/v1/tenants',
        {
          method: 'POST',
          idempotencyKey: idempotencyKeyRef.current,
          body: {
            business_name: businessName,
            business_type_key: businessTypeKey,
            owner_name: ownerName,
            phone: phone.trim() || undefined,
            email: email.trim() || undefined,
            password: password || undefined,
            country_code: countryCode.replace(/\D/g, '') || '91',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
            currency: currency.trim().toUpperCase() || 'INR',
            address: address.trim() || undefined,
          },
        },
      );
      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      if (onSuccessRedirect) {
        onSuccessRedirect();
      } else {
        router.replace(profile ? getHomeRouteForRole(profile.role) : '/today');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error ? <ErrorBanner message={error} /> : null}

      <div>
        <label
          htmlFor="setup-biz-name"
          className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
        >
          Business name
        </label>
        <Input
          id="setup-biz-name"
          required
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder="Sri Mobile Care"
        />
      </div>

      <div>
        <span className="mb-2 block text-xs font-semibold text-[var(--cd-text-muted)]">
          Business type
        </span>
        <div className={`grid grid-cols-1 gap-2.5 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2'}`}>
          {BUSINESS_PRESET_OPTIONS.map((opt) => {
            const active = businessTypeKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setBusinessTypeKey(opt.key)}
                className={`relative min-h-[48px] rounded-[20px] border p-3.5 pr-11 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                  active
                    ? 'border-[var(--cd-forest)] bg-[var(--cd-surface-sage)] text-[#06301D] shadow-sm dark:text-white'
                    : 'border-[var(--cd-border)] bg-[var(--cd-surface-warm)] hover:border-[var(--cd-border-strong)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute right-3 top-3 inline-flex h-6 w-6 items-center justify-center rounded-full ${
                    active
                      ? 'bg-[#06301D] text-white'
                      : 'bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
                  }`}
                >
                  {active ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                </span>
                <p className="font-[family-name:var(--cd-font-display)] text-sm font-bold">
                  {opt.label}
                </p>
                <p className="mt-0.5 text-[11px] opacity-80">{opt.sub}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="setup-owner-name"
            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
          >
            Owner full name
          </label>
          <Input
            id="setup-owner-name"
            required
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            placeholder="Rajesh S"
          />
        </div>
        <div>
          <label
            htmlFor="setup-phone"
            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
          >
            Phone / WhatsApp number
          </label>
          <Input
            id="setup-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="setup-email"
            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
          >
            Email address
          </label>
          <Input
            id="setup-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="owner@shop.in"
          />
        </div>
        <div>
          <label
            htmlFor="setup-password"
            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
          >
            Password (min 8 chars)
          </label>
          <Input
            id="setup-password"
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Create password"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_96px_96px]">
        <div>
          <label
            htmlFor="setup-address"
            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
          >
            Business address
          </label>
          <Input
            id="setup-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Gandhipuram, Coimbatore"
          />
        </div>
        <div>
          <label
            htmlFor="setup-country-code"
            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
          >
            Code
          </label>
          <Input
            id="setup-country-code"
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            className="text-center font-mono"
          />
        </div>
        <div>
          <label
            htmlFor="setup-currency"
            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
          >
            Currency
          </label>
          <Input
            id="setup-currency"
            maxLength={3}
            value={currency}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            className="text-center font-mono uppercase"
          />
        </div>
      </div>

      <PillButton
        type="submit"
        variant="orange"
        withArrow
        disabled={submitting}
        className="w-full justify-between"
      >
        {submitting ? 'Creating workspace...' : 'Create workspace'}
      </PillButton>
    </form>
  );
}

export function OwnerAuthPortal({
  initialTab = 'login',
  nextPath = null,
}: {
  initialTab?: OwnerPortalTab;
  nextPath?: string | null;
}) {
  const router = useRouter();
  const { me, logout, setSessionTokens } = useAuth();

  const [tab, setTab] = useState<OwnerPortalTab>(initialTab);
  const [loginMethod, setLoginMethod] = useState<'otp' | 'password'>('password');

  // OTP state (phone-first)
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [resendSec, setResendSec] = useState(0);

  // Password state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (resendSec <= 0) return;
    const timer = window.setTimeout(() => setResendSec((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSec]);

  const destination =
    channel === 'sms'
      ? `${countryCode.startsWith('+') ? countryCode : `+${countryCode}`}${phoneDigits.replace(/\D/g, '')}`
      : emailInput.trim();

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setWakingUp(false);
    setCanRetry(false);
    setError(null);
    setStatusMessage(null);
    try {
      await apiRequest('/api/v1/auth/otp/request', {
        method: 'POST',
        body: { channel, destination, purpose: 'login' },
        onSlowStart: () => setWakingUp(true),
      });
      setOtpSent(true);
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setResendSec(24);
    } catch (err: unknown) {
      setError(getFriendlyTenantErrorMessage(err));
    } finally {
      setWakingUp(false);
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const otpCode = otpDigits.join('');
    if (otpCode.length !== OTP_LENGTH) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    setSubmitting(true);
    setWakingUp(false);
    setCanRetry(false);
    setError(null);
    try {
      const res = await apiRequest<{
        needs_onboarding: boolean;
        access_token: string | null;
        refresh_token: string | null;
      }>('/api/v1/auth/otp/verify', {
        method: 'POST',
        body: { channel, destination, code: otpCode, purpose: 'login', portal: 'owner' },
        onSlowStart: () => setWakingUp(true),
      });

      if (res.needs_onboarding || !res.access_token || !res.refresh_token) {
        setTab('create');
        setStatusMessage('Phone/email verified. Complete your business workspace setup below.');
        return;
      }
      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace(nextPath ?? (profile ? getHomeRouteForRole(profile.role) : '/today'));
    } catch (err: unknown) {
      setError(getFriendlyTenantErrorMessage(err));
    } finally {
      setWakingUp(false);
      setSubmitting(false);
    }
  };

  const submitPasswordLogin = async () => {
    setSubmitting(true);
    setWakingUp(false);
    setCanRetry(false);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiRequest<{
        needs_onboarding?: boolean;
        access_token: string | null;
        refresh_token: string | null;
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), password, portal: 'owner' },
        onSlowStart: () => setWakingUp(true),
      });

      if (res.needs_onboarding || !res.access_token || !res.refresh_token) {
        setError(
          'Your account does not have active shop access (it may be deactivated or not added to a shop yet).',
        );
        return;
      }

      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace(nextPath ?? (profile ? getHomeRouteForRole(profile.role) : '/today'));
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

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    await submitPasswordLogin();
  };

  return (
    <main className="grid min-h-[100dvh] bg-[var(--cd-bg)] lg:grid-cols-2">
      {/* Left Deep Forest Stage */}
      <section className="hidden flex-col justify-between bg-[#06301D] bg-[radial-gradient(circle_at_top_right,rgba(183,232,192,0.18),transparent_52%)] p-12 text-white lg:flex">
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
              Counter Desk
            </p>
          </div>

          <div className="mt-10">
            <TiltedLabelTag tone="mint">Shop Owner Portal</TiltedLabelTag>
            <h2 className="mt-4 max-w-md font-[family-name:var(--cd-font-display)] text-5xl font-extrabold leading-[1.02] tracking-tight text-white">
              Run your{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                front desk
              </span>{' '}
              effortlessly.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              Create your business workspace, invite technicians and staff, and manage billing,
              reports, and daily bookings.
            </p>
          </div>
        </div>

        <div className="my-6">
          <div className="mb-2 flex items-center justify-between px-4">
            <GlassChip leader leaderDirection="down">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0B4D2E]" aria-hidden="true" />
              14-day Growth trial
            </GlassChip>
            <GlassChip leader leaderDirection="down">
              <MessageCircle className="h-3.5 w-3.5 text-[#D44507]" aria-hidden="true" />
              WhatsApp ready
            </GlassChip>
          </div>
          <OverlapHeroCard
            tone="mint"
            className="mx-auto max-w-md"
            peekContent={<CounterHeroPeekIllustration className="h-36 w-52" />}
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#06301D]">
              <span>Owner Workspace</span>
              <span className="rounded-full bg-[#06301D] px-2.5 py-0.5 text-white">Live RLS</span>
            </div>
            <p className="mt-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[#06301D]">
              Zero missed follow-ups
            </p>
          </OverlapHeroCard>
        </div>

        <p className="text-xs text-white/65">14-day trial, no credit card needed.</p>
      </section>

      {/* Right Panel */}
      <section className="flex flex-col items-center justify-center p-5 sm:p-10">
        <div className="cd-animate-in w-full max-w-lg">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/login"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All sign-in options</span>
            </Link>
            <Link
              href="/login?type=employee"
              className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--cd-accent-text)] underline"
            >
              Employee / Technician login
            </Link>
          </div>

          <div className="mb-5">
            <TiltedLabelTag tone="mint">Owner Workspace</TiltedLabelTag>
            <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight text-[var(--cd-text)]">
              {tab === 'create' ? 'Create New Workspace' : 'Shop Owner sign in'}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">
              {tab === 'create'
                ? 'Start a 14-day Growth trial. No card needed.'
                : '14-day trial, no card needed.'}
            </p>
            {me ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 py-3 text-xs shadow-[var(--cd-shadow-card)]">
                <span className="text-[var(--cd-text-muted)]">
                  Active session: <strong className="text-[var(--cd-text)]">{me.user.name}</strong>{' '}
                  ({me.role})
                </span>
                <div className="flex items-center gap-2">
                  <Link
                    href={getHomeRouteForRole(me.role)}
                    className="font-bold text-[var(--cd-accent-text)] underline"
                  >
                    Open workspace
                  </Link>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="font-semibold text-[var(--cd-text)] underline"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Role Portal Action Tabs */}
          <div
            role="tablist"
            aria-label="Shop Owner actions"
            className="mb-5 grid grid-cols-2 gap-1.5 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`min-h-[44px] rounded-full px-3 text-xs font-bold transition-colors ${
                tab === 'login'
                  ? 'bg-[#06301D] text-white shadow-sm'
                  : 'text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'create'}
              onClick={() => {
                setTab('create');
                setError(null);
              }}
              className={`min-h-[44px] rounded-full px-3 text-xs font-bold transition-colors ${
                tab === 'create'
                  ? 'bg-[#06301D] text-white shadow-sm'
                  : 'text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
              }`}
            >
              Create Workspace
            </button>
          </div>

          <div className="rounded-[32px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)]/92 p-6 shadow-[var(--cd-shadow-float)] backdrop-blur-md sm:p-7">
            {statusMessage ? (
              <div
                role="status"
                className="mb-4 rounded-[20px] border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-3 text-xs font-semibold text-[var(--cd-status-green-fg)]"
              >
                {statusMessage}
              </div>
            ) : null}

            {tab === 'create' ? (
              <CreateWorkspaceForm compact />
            ) : (
              <>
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
                  <div className="mb-4">
                    <ErrorBanner
                      message={error}
                      onRetry={
                        canRetry && loginMethod === 'password'
                          ? () => void submitPasswordLogin()
                          : undefined
                      }
                    />
                  </div>
                ) : null}

                {loginMethod === 'otp' ? (
                  !otpSent ? (
                    <form onSubmit={handleRequestOtp} className="flex flex-col gap-4">
                      {channel === 'sms' ? (
                        <div>
                          <label
                            htmlFor="otp-phone"
                            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                          >
                            Mobile number
                          </label>
                          <div className="flex gap-2">
                            <input
                              aria-label="Country code"
                              value={countryCode}
                              onChange={(e) => setCountryCode(e.target.value)}
                              className="min-h-[48px] w-20 rounded-[var(--cd-radius-md)] border border-[var(--cd-border-strong)] bg-[var(--cd-surface)] px-3 text-center font-mono text-sm font-semibold focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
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
                            className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                          >
                            Email address
                          </label>
                          <Input
                            id="otp-email"
                            type="email"
                            required
                            placeholder="owner@shop.in"
                            value={emailInput}
                            onChange={(e) => setEmailInput(e.target.value)}
                          />
                        </div>
                      )}

                      <PillButton
                        type="submit"
                        variant="orange"
                        withArrow
                        disabled={submitting}
                        className="w-full justify-between"
                      >
                        {submitting ? 'Sending OTP...' : 'Send OTP'}
                      </PillButton>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setChannel((c) => (c === 'sms' ? 'email' : 'sms'));
                            setError(null);
                          }}
                          className="min-h-[44px] font-semibold text-[var(--cd-accent-text)] underline"
                        >
                          {channel === 'sms' ? 'Use email instead' : 'Use mobile number instead'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLoginMethod('password');
                            setError(null);
                          }}
                          className="min-h-[44px] font-semibold text-[var(--cd-text-muted)] underline"
                        >
                          Sign in with password
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
                      <p className="text-xs text-[var(--cd-text-muted)]">
                        Enter the 6-digit code sent to{' '}
                        <strong className="font-mono">{destination}</strong>.
                      </p>
                      <OtpSixDigitInput digits={otpDigits} onChange={setOtpDigits} />
                      <PillButton
                        type="submit"
                        variant="orange"
                        withArrow
                        disabled={submitting}
                        className="w-full justify-between"
                      >
                        {submitting ? 'Verifying...' : 'Verify & continue'}
                      </PillButton>
                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSent(false);
                            setOtpDigits(Array(OTP_LENGTH).fill(''));
                          }}
                          className="min-h-[44px] text-[var(--cd-text-muted)] underline"
                        >
                          Change {channel === 'sms' ? 'number' : 'email'}
                        </button>
                        {resendSec > 0 ? (
                          <span className="text-[var(--cd-text-muted)]">
                            Resend in {resendSec}s
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={handleRequestOtp}
                            className="min-h-[44px] font-semibold text-[var(--cd-accent-text)] underline"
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
                        className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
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
                        className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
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
                    <PillButton
                      type="submit"
                      variant="orange"
                      withArrow
                      disabled={submitting}
                      className="w-full justify-between"
                    >
                      {submitting ? (wakingUp ? 'Waking up server...' : 'Signing in...') : 'Sign in'}
                    </PillButton>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setLoginMethod('otp');
                          setError(null);
                        }}
                        className="min-h-[44px] font-semibold text-[var(--cd-accent-text)] underline"
                      >
                        Sign in with OTP instead
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>

          {tab === 'login' ? (
            <p className="mt-5 text-center text-xs text-[var(--cd-text-muted)]">
              New business?{' '}
              <button
                type="button"
                onClick={() => setTab('create')}
                className="font-bold text-[var(--cd-orange-text)] underline"
              >
                Create workspace
              </button>
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}
