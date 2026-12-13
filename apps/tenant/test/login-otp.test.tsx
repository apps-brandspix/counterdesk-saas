import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TenantLoginPage from '../src/app/login/page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const stableAuth = {
  me: null,
  setSessionTokens: vi.fn(),
};

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('TenantLoginPage C1 layout & 6-box OTP (F-13)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('defaults to phone OTP with +91, starts 24s countdown, and supports 6-digit paste', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    render(<TenantLoginPage />);

    expect((screen.getByLabelText('Country code') as HTMLInputElement).value).toBe('+91');
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /send otp/i }));

    await waitFor(() => {
      expect(screen.getByText(/resend in 24s/i)).toBeTruthy();
    });

    const box1 = screen.getByLabelText('OTP digit 1') as HTMLInputElement;
    expect(box1.getAttribute('autocomplete')).toBe('one-time-code');
    expect(box1.getAttribute('inputmode')).toBe('numeric');

    fireEvent.paste(box1, {
      clipboardData: { getData: () => '123456' },
    });

    expect((screen.getByLabelText('OTP digit 1') as HTMLInputElement).value).toBe('1');
    expect((screen.getByLabelText('OTP digit 6') as HTMLInputElement).value).toBe('6');
  });
});
