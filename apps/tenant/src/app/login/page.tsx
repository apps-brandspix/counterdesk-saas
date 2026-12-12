'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { Button, ErrorBanner, SurfaceCard } from '../../components/ui/primitives';

export default function TenantLoginPage() {
  const router = useRouter();
  const { me, setSessionTokens } = useAuth();
  const [mode, setMode] = useState<'otp' | 'password'>('otp');

  // OTP state
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [destination, setDestination] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [resendSec, setResendSec] = useState(0);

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
      setResendSec(30);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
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

  return (
    <main className="grid min-h-[100dvh] bg-[var(--cd-bg)] lg:grid-cols-2">
      <section className="hidden flex-col justify-between border-r border-[var(--cd-border)] bg-[var(--cd-sidebar-bg)] p-10 text-[var(--cd-sidebar-fg)] lg:flex">
        <div>
          <p className="text-base font-semibold">Counter Desk</p>
          <p className="mt-2 max-w-sm text-sm text-[var(--cd-sidebar-muted)]">
            Appointments, customers, service cards, and click-to-chat reminders for service
            businesses.
          </p>
        </div>
        <p className="text-xs text-[var(--cd-sidebar-muted)]">14-day trial, no card needed.</p>
      </section>

      <section className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md">
          <div className="mb-6">
            <h1 className="text-xl font-semibold text-[var(--cd-text)]">
              Sign in to Counter Desk
            </h1>
            <p className="mt-1 text-sm text-[var(--cd-text-muted)]">
              14-day trial, no card needed.
            </p>
          </div>

          <div className="mb-4 flex gap-2 border-b border-[var(--cd-border)] pb-2">
            <button
              type="button"
              onClick={() => {
                setMode('otp');
                setError(null);
              }}
              className={`min-h-[40px] rounded-md px-3 text-sm font-medium ${
                mode === 'otp'
                  ? 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent)]'
                  : 'text-[var(--cd-text-muted)]'
              }`}
            >
              OTP Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('password');
                setError(null);
              }}
              className={`min-h-[40px] rounded-md px-3 text-sm font-medium ${
                mode === 'password'
                  ? 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent)]'
                  : 'text-[var(--cd-text-muted)]'
              }`}
            >
              Password
            </button>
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
                  <div>
                    <label
                      htmlFor="otp-channel"
                      className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                    >
                      Channel
                    </label>
                    <select
                      id="otp-channel"
                      value={channel}
                      onChange={(e) => setChannel(e.target.value as 'sms' | 'email')}
                      className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                    >
                      <option value="sms">Mobile number (SMS)</option>
                      <option value="email">Email address</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="otp-destination"
                      className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                    >
                      {channel === 'sms' ? 'Mobile number' : 'Email address'}
                    </label>
                    <input
                      id="otp-destination"
                      type={channel === 'email' ? 'email' : 'tel'}
                      required
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder={channel === 'sms' ? '+91 98765 43210' : 'owner@shop.in'}
                      className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                    />
                  </div>
                  <Button type="submit" variant="primary" disabled={submitting} className="w-full">
                    {submitting ? 'Sending...' : 'Send OTP'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
                  <p className="text-xs text-[var(--cd-text-muted)]">
                    Enter the 6-digit code sent to {destination}.
                  </p>
                  <div>
                    <label
                      htmlFor="otp-code"
                      className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                    >
                      6-digit code
                    </label>
                    <input
                      id="otp-code"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 font-mono text-base tracking-widest"
                    />
                  </div>
                  <Button type="submit" variant="primary" disabled={submitting} className="w-full">
                    {submitting ? 'Verifying...' : 'Verify & sign in'}
                  </Button>
                  <div className="flex items-center justify-between text-xs text-[var(--cd-text-muted)]">
                    <button
                      type="button"
                      onClick={() => setOtpSent(false)}
                      className="underline"
                    >
                      Change {channel === 'sms' ? 'number' : 'email'}
                    </button>
                    {resendSec > 0 ? (
                      <span>Resend in {resendSec}s</span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => void handleRequestOtp(e)}
                        className="underline"
                      >
                        Resend code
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
                    className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Email or mobile number
                  </label>
                  <input
                    id="login-identifier"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="owner@shop.in"
                    className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                  >
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                  />
                </div>
                <Button type="submit" variant="primary" disabled={submitting} className="w-full">
                  {submitting ? 'Signing in...' : 'Sign in'}
                </Button>
              </form>
            )}

            <div className="mt-4 border-t border-[var(--cd-border)] pt-3 text-xs text-[var(--cd-text-muted)]">
              New business?{' '}
              <Link href="/setup" className="font-medium text-[var(--cd-accent)] underline">
                Set up a workspace
              </Link>
            </div>
          </SurfaceCard>
        </div>
      </section>
    </main>
  );
}
