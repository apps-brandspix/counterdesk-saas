'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, KeyRound, UserCheck, Wrench } from 'lucide-react';
import {
  CounterHeroPeekIllustration,
  GlassChip,
  OverlapHeroCard,
  PillButton,
  StatusPill,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { apiRequest, getFriendlyTenantErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { getHomeRouteForRole } from '../../lib/role-routing';
import { ErrorBanner, Input } from '../ui/primitives';
import { OTP_LENGTH, OtpSixDigitInput } from './otp-recovery-panel';

export type EmployeePortalTab = 'login' | 'register';

interface InvitationPreview {
  tenant_name: string;
  business_type_label: string;
  practitioner_label: string;
  role: 'manager' | 'staff' | 'practitioner';
  invited_name: string;
  masked_contact: string;
  requires_password_setup: boolean;
  expires_at: string;
}

export function EmployeeAuthPortal({
  initialTab = 'login',
  nextPath = null,
}: {
  initialTab?: EmployeePortalTab;
  nextPath?: string | null;
}) {
  const router = useRouter();
  const { me, logout, setSessionTokens } = useAuth();

  const [tab, setTab] = useState<EmployeePortalTab>(initialTab);
  const [loginMethod, setLoginMethod] = useState<'otp' | 'password'>('password');

  // Login OTP state
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [resendSec, setResendSec] = useState(0);

  // Login password state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Join workspace / invitation registration state
  const [inviteCode, setInviteCode] = useState('');
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [useOtpVerification, setUseOtpVerification] = useState(false);
  const [regOtpChannel, setRegOtpChannel] = useState<'sms' | 'email'>('email');
  const [regOtpSent, setRegOtpSent] = useState(false);
  const [regOtpDigits, setRegOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));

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

  const handlePreviewInvite = useCallback(async (codeToCheck: string) => {
    const trimmed = codeToCheck.trim();
    if (trimmed.length < 6) {
      setPreview(null);
      return;
    }
    setPreviewLoading(true);
    setError(null);
    try {
      const res = await apiRequest<InvitationPreview>('/api/v1/auth/invitations/preview', {
        method: 'POST',
        body: { invite_code: trimmed },
      });
      setPreview(res);
      setEmpName((prev) => prev || res.invited_name);
    } catch (err: unknown) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Invalid or expired invitation code');
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  // Read optional invite code from URL fragment (#invite=...) without exposing token in query string/server logs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (hash.startsWith('#invite=')) {
      const rawCode = decodeURIComponent(hash.slice('#invite='.length)).trim();
      if (rawCode) {
        setInviteCode(rawCode);
        setTab('register');
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        void handlePreviewInvite(rawCode);
      }
    }
  }, [handlePreviewInvite]);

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
        access_token: string | null;
        refresh_token: string | null;
      }>('/api/v1/auth/otp/verify', {
        method: 'POST',
        body: { channel, destination, code: otpCode, purpose: 'login', portal: 'employee' },
        onSlowStart: () => setWakingUp(true),
      });

      if (!res.access_token || !res.refresh_token) {
        setError('No active employee workspace found. Register using your invitation code.');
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
        body: { identifier: identifier.trim(), password, portal: 'employee' },
        onSlowStart: () => setWakingUp(true),
      });

      if (res.needs_onboarding || !res.access_token || !res.refresh_token) {
        setError(
          'Your employee account has been deactivated or has no active shop access. Contact your shop owner.',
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

  const handleSendRegOtp = async () => {
    const dest = regOtpChannel === 'email' ? empEmail.trim() : empPhone.trim();
    if (!dest) {
      setError(`Enter your ${regOtpChannel === 'email' ? 'email address' : 'phone number'} first.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/auth/otp/request', {
        method: 'POST',
        body: { channel: regOtpChannel, destination: dest, purpose: 'login' },
      });
      setRegOtpSent(true);
      setRegOtpDigits(Array(OTP_LENGTH).fill(''));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send verification OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empEmail.trim() && !empPhone.trim()) {
      setError('Enter the email address or phone number invited by your business.');
      return;
    }
    const otpCode = useOtpVerification ? regOtpDigits.join('') : undefined;
    if (useOtpVerification && (!otpCode || otpCode.length !== OTP_LENGTH)) {
      setError('Enter the 6-digit OTP code sent to your contact.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        access_token: string;
        refresh_token: string;
        memberships: Array<{ tenant_id: string }>;
      }>('/api/v1/auth/invitations/accept', {
        method: 'POST',
        body: {
          invite_code: inviteCode.trim(),
          name: empName.trim(),
          email: empEmail.trim() || undefined,
          phone: empPhone.trim() || undefined,
          password: empPassword || undefined,
          otp_channel: useOtpVerification ? regOtpChannel : undefined,
          otp_code: otpCode,
        },
      });

      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      if (res.memberships.length > 1) {
        router.replace('/tenants');
      } else {
        router.replace(profile ? getHomeRouteForRole(profile.role) : '/staff');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not complete registration');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-[100dvh] bg-[var(--cd-bg)] lg:grid-cols-2">
      {/* Left Deep Charcoal / Orange-Tinted Employee Stage */}
      <section className="hidden flex-col justify-between bg-[#14231C] bg-[radial-gradient(circle_at_top_right,rgba(255,106,43,0.18),transparent_52%)] p-12 text-white lg:flex">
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
              Counter Desk Team
            </p>
          </div>

          <div className="mt-10">
            <TiltedLabelTag tone="orange">Counter &amp; Floor Desk</TiltedLabelTag>
            <h2 className="mt-4 max-w-md font-[family-name:var(--cd-font-display)] text-5xl font-extrabold leading-[1.02] tracking-tight text-white">
              Stay ahead of{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#FF9A6B]">
                every job
              </span>{' '}
              today.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              Sign in with your approved role (Manager, Staff, or Technician/Practitioner), or accept
              your business invitation code to join an existing workspace.
            </p>
          </div>
        </div>

        <div className="my-6">
          <div className="mb-2 flex items-center justify-between px-4">
            <GlassChip leader leaderDirection="down">
              <UserCheck className="h-3.5 w-3.5 text-[#0B4D2E]" aria-hidden="true" />
              Role-scoped access
            </GlassChip>
            <GlassChip leader leaderDirection="down">
              <KeyRound className="h-3.5 w-3.5 text-[#D44507]" aria-hidden="true" />
              Invite-only join
            </GlassChip>
          </div>
          <OverlapHeroCard
            tone="blush"
            className="mx-auto max-w-md"
            peekContent={<CounterHeroPeekIllustration className="h-36 w-52" />}
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#1D1F1E]">
              <span className="inline-flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-[#D44507]" aria-hidden="true" />
                Team Workbench
              </span>
              <span className="rounded-full bg-[#1D1F1E] px-2.5 py-0.5 text-white">RBAC</span>
            </div>
            <p className="mt-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[#1D1F1E]">
              Manager · Staff · Practitioner
            </p>
          </OverlapHeroCard>
        </div>

        <p className="text-xs text-white/65">
          Permissions and workspace access are verified by your business owner.
        </p>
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
              href="/login?type=owner"
              className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--cd-accent-text)] underline"
            >
              Shop Owner sign in
            </Link>
          </div>

          <div className="mb-5">
            <TiltedLabelTag tone="orange">Staff &amp; Practitioner</TiltedLabelTag>
            <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight text-[var(--cd-text)]">
              {tab === 'register' ? 'Join Existing Workspace' : 'Employee & Technician sign in'}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">
              {tab === 'register'
                ? 'Enter your invitation code and matching contact details to activate your account.'
                : 'Use the mobile number or email invited by your shop owner.'}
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

          {/* Employee Action Tabs */}
          <div
            role="tablist"
            aria-label="Employee authentication options"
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
                  ? 'bg-[var(--cd-charcoal)] text-white shadow-sm'
                  : 'text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
              }`}
            >
              Employee Login
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`min-h-[44px] rounded-full px-3 text-xs font-bold transition-colors ${
                tab === 'register'
                  ? 'bg-[var(--cd-charcoal)] text-white shadow-sm'
                  : 'text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
              }`}
            >
              Join Workspace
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

            {tab === 'register' ? (
              <form onSubmit={handleAcceptInvitation} className="flex flex-col gap-4">
                {error ? <ErrorBanner message={error} /> : null}

                <div>
                  <label
                    htmlFor="emp-invite-code"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Workspace invitation code
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="emp-invite-code"
                      required
                      placeholder="CD-..."
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      className="font-mono"
                    />
                    <button
                      type="button"
                      disabled={previewLoading || inviteCode.trim().length < 6}
                      onClick={() => void handlePreviewInvite(inviteCode)}
                      className="min-h-[48px] shrink-0 rounded-[var(--cd-radius-md)] border border-[var(--cd-border-strong)] bg-[var(--cd-surface-warm)] px-4 text-xs font-bold text-[var(--cd-text)] hover:bg-[var(--cd-surface-tinted)] disabled:opacity-50"
                    >
                      {previewLoading ? 'Checking...' : 'Verify code'}
                    </button>
                  </div>
                </div>

                {preview ? (
                  <div className="rounded-[20px] border border-[var(--cd-status-green-fg)]/30 bg-[var(--cd-status-green-bg)] p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[var(--cd-status-green-fg)]">
                        {preview.tenant_name} ({preview.business_type_label})
                      </span>
                      <StatusPill tone="green">
                        Role: {preview.role === 'practitioner' ? preview.practitioner_label : preview.role}
                      </StatusPill>
                    </div>
                    <p className="mt-1 text-[var(--cd-text-muted)]">
                      Invited contact: <span className="font-mono">{preview.masked_contact}</span>
                    </p>
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="emp-full-name"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Full name
                  </label>
                  <Input
                    id="emp-full-name"
                    required
                    placeholder="Kiran Tech"
                    value={empName}
                    onChange={(e) => setEmpName(e.target.value)}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="emp-email"
                      className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                    >
                      Invited email address
                    </label>
                    <Input
                      id="emp-email"
                      type="email"
                      placeholder="staff@shop.in"
                      value={empEmail}
                      onChange={(e) => setEmpEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="emp-phone"
                      className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                    >
                      Invited phone number
                    </label>
                    <Input
                      id="emp-phone"
                      type="tel"
                      placeholder="+91 98765 43210"
                      value={empPhone}
                      onChange={(e) => setEmpPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="emp-password"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    {preview && !preview.requires_password_setup
                      ? 'Existing account password'
                      : 'Create password (min 8 characters)'}
                  </label>
                  <Input
                    id="emp-password"
                    type="password"
                    minLength={8}
                    required={!useOtpVerification}
                    value={empPassword}
                    onChange={(e) => setEmpPassword(e.target.value)}
                    placeholder="Enter at least 8 characters"
                  />
                </div>

                <div className="rounded-[20px] border border-[var(--cd-border)] bg-[var(--cd-surface-warm)] p-3.5 text-xs">
                  <label className="flex items-center gap-2 font-semibold text-[var(--cd-text)]">
                    <input
                      type="checkbox"
                      checked={useOtpVerification}
                      onChange={(e) => setUseOtpVerification(e.target.checked)}
                      className="h-4 w-4 accent-[var(--cd-accent)]"
                    />
                    Verify identity with 6-digit OTP
                  </label>
                  {useOtpVerification ? (
                    <div className="mt-3 flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setRegOtpChannel('email')}
                          className={`min-h-[36px] rounded-full px-3 text-xs font-bold ${
                            regOtpChannel === 'email'
                              ? 'bg-[var(--cd-charcoal)] text-white'
                              : 'bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
                          }`}
                        >
                          Email OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => setRegOtpChannel('sms')}
                          className={`min-h-[36px] rounded-full px-3 text-xs font-bold ${
                            regOtpChannel === 'sms'
                              ? 'bg-[var(--cd-charcoal)] text-white'
                              : 'bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
                          }`}
                        >
                          SMS OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSendRegOtp()}
                          disabled={submitting}
                          className="ml-auto min-h-[36px] font-bold text-[var(--cd-accent-text)] underline"
                        >
                          {regOtpSent ? 'Resend OTP' : 'Send OTP'}
                        </button>
                      </div>
                      <OtpSixDigitInput digits={regOtpDigits} onChange={setRegOtpDigits} />
                    </div>
                  ) : null}
                </div>

                <PillButton
                  type="submit"
                  variant="orange"
                  withArrow
                  disabled={submitting}
                  className="w-full justify-between"
                >
                  {submitting ? 'Completing registration...' : 'Complete registration & join'}
                </PillButton>
              </form>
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
                            placeholder="staff@shop.in"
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
              Have a workspace invitation code?{' '}
              <button
                type="button"
                onClick={() => setTab('register')}
                className="font-bold text-[var(--cd-orange-text)] underline"
              >
                Join existing workspace
              </button>
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}
