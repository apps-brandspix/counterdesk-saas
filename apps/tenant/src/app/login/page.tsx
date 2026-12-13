'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { Button, ErrorBanner, Input, SurfaceCard } from '../../components/ui/primitives';

const OTP_LENGTH = 6;

export default function TenantLoginPage() {
  const router = useRouter();
  const { me, setSessionTokens } = useAuth();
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
    if (me) {
      router.replace('/today');
    }
  }, [me, router]);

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
      await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace('/today');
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

      await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace(res.memberships.length > 1 ? '/tenants' : '/today');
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
      <section className="hidden flex-col justify-between bg-[var(--cd-sidebar-bg)] p-12 text-[var(--cd-sidebar-fg)] lg:flex">
        <div>
          <p className="font-[family-name:var(--cd-font-display)] text-xl font-bold">Counter Desk</p>
          <h2 className="mt-8 max-w-md font-[family-name:var(--cd-font-display)] text-4xl font-bold leading-tight">
            Run your front desk without missing a follow-up.
          </h2>
          <p className="mt-4 max-w-sm text-sm text-[var(--cd-sidebar-muted)]">
            Appointments, customers, service cards, and click-to-chat WhatsApp reminders in one
            calm workspace.
          </p>
        </div>
        <p className="text-xs text-[var(--cd-sidebar-muted)]">14-day trial, no card needed.</p>
      </section>

      <section className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md">
          <div className="mb-6">
            <h1 className="font-[family-name:var(--cd-font-display)] text-2xl font-bold text-[var(--cd-text)]">
              Sign in to Counter Desk
            </h1>
            <p className="mt-1 text-sm text-[var(--cd-text-muted)]">
              14-day trial, no card needed.
            </p>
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
                        placeholder="owner@shop.in"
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

          <p className="mt-4 text-center text-xs text-[var(--cd-text-muted)]">
            New business?{' '}
            <Link href="/setup" className="font-medium text-[var(--cd-accent-text)] underline">
              Create workspace
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
