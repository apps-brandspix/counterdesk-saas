'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PillButton } from '@counterdesk/ui';
import { apiRequest } from '../../lib/api';
import { ErrorBanner, Input } from '../ui/primitives';

export const OTP_LENGTH = 6;

export function OtpSixDigitInput({
  digits,
  onChange,
}: {
  digits: string[];
  onChange: (next: string[]) => void;
}) {
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  const handleDigitChange = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly.length > 1) {
      const next = [...digits];
      for (let i = 0; i < OTP_LENGTH - index; i += 1) {
        if (digitsOnly[i]) {
          next[index + i] = digitsOnly[i]!;
        }
      }
      onChange(next);
      const focusIdx = Math.min(OTP_LENGTH - 1, index + digitsOnly.length);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = digitsOnly;
    onChange(next);
    if (digitsOnly && index < OTP_LENGTH - 1) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) {
      return;
    }
    e.preventDefault();
    const next = Array(OTP_LENGTH).fill('');
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i]!;
    }
    onChange(next);
    otpRefs.current[Math.min(OTP_LENGTH - 1, pasted.length - 1)]?.focus();
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="6-digit OTP">
      {digits.map((digit, idx) => (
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
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={idx === 0 ? handlePaste : undefined}
          className="h-13 w-12 min-h-[48px] rounded-[18px] border border-[var(--cd-border-strong)] bg-[var(--cd-surface-warm)] text-center font-mono text-lg font-bold focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
        />
      ))}
    </div>
  );
}

export function ForgotPasswordOtpForm({
  onResetComplete,
  onCancel,
}: {
  onResetComplete: (identifier: string) => void;
  onCancel: () => void;
}) {
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [email, setEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resendSec, setResendSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (resendSec <= 0) return;
    const timer = window.setTimeout(() => setResendSec((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSec]);

  const destination =
    channel === 'sms'
      ? `${countryCode.startsWith('+') ? countryCode : `+${countryCode}`}${phoneDigits.replace(/\D/g, '')}`
      : email.trim();

  const handleRequestRecoveryOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/auth/otp/request', {
        method: 'POST',
        body: { channel, destination, purpose: 'password_reset' },
      });
      setOtpSent(true);
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setResendSec(24);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send recovery OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otpDigits.join('');
    if (code.length !== OTP_LENGTH) {
      setError('Enter the 6-digit recovery code.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/auth/password/reset', {
        method: 'POST',
        body: { channel, destination, code, new_password: newPassword },
      });
      setSuccess(true);
      window.setTimeout(() => onResetComplete(destination), 1200);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--cd-status-green-bg)] text-[var(--cd-status-green-fg)]">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="font-[family-name:var(--cd-font-display)] text-base font-bold text-[var(--cd-text)]">
          Password updated
        </p>
        <p className="text-xs text-[var(--cd-text-muted)]">
          Redirecting you back to sign in with your new password...
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? <ErrorBanner message={error} /> : null}

      {!otpSent ? (
        <form onSubmit={handleRequestRecoveryOtp} className="flex flex-col gap-4">
          <p className="text-xs text-[var(--cd-text-muted)]">
            Verify your registered phone number or email via OTP to set a new password.
          </p>
          {channel === 'sms' ? (
            <div>
              <label
                htmlFor="recovery-phone"
                className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
              >
                Registered mobile number
              </label>
              <div className="flex gap-2">
                <input
                  aria-label="Recovery country code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="min-h-[48px] w-20 rounded-[var(--cd-radius-md)] border border-[var(--cd-border-strong)] bg-[var(--cd-surface)] px-3 text-center font-mono text-sm font-semibold focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
                />
                <Input
                  id="recovery-phone"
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
                htmlFor="recovery-email"
                className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
              >
                Registered email address
              </label>
              <Input
                id="recovery-email"
                type="email"
                required
                placeholder="name@shop.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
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
            {submitting ? 'Sending recovery code...' : 'Send recovery OTP'}
          </PillButton>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setChannel((c) => (c === 'sms' ? 'email' : 'sms'));
                setError(null);
              }}
              className="min-h-[44px] font-semibold text-[var(--cd-accent-text)] underline"
            >
              {channel === 'sms' ? 'Recover with email instead' : 'Recover with mobile instead'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] font-semibold text-[var(--cd-text-muted)] underline"
            >
              Back to sign in
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleResetPassword} className="flex flex-col gap-4">
          <p className="text-xs text-[var(--cd-text-muted)]">
            Enter the 6-digit recovery code sent to <strong className="font-mono">{destination}</strong>.
          </p>
          <OtpSixDigitInput digits={otpDigits} onChange={setOtpDigits} />
          <div>
            <label
              htmlFor="recovery-new-password"
              className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
            >
              New password (min 8 characters)
            </label>
            <Input
              id="recovery-new-password"
              type="password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="recovery-confirm-password"
              className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
            >
              Confirm new password
            </label>
            <Input
              id="recovery-confirm-password"
              type="password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
          <PillButton
            type="submit"
            variant="orange"
            withArrow
            disabled={submitting}
            className="w-full justify-between"
          >
            {submitting ? 'Updating password...' : 'Reset password'}
          </PillButton>
          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => setOtpSent(false)}
              className="min-h-[44px] text-[var(--cd-text-muted)] underline"
            >
              Change contact
            </button>
            {resendSec > 0 ? (
              <span className="text-[var(--cd-text-muted)]">Resend in {resendSec}s</span>
            ) : (
              <button
                type="button"
                onClick={handleRequestRecoveryOtp}
                className="min-h-[44px] font-semibold text-[var(--cd-accent-text)] underline"
              >
                Resend OTP
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
