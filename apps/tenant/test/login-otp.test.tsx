import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TenantLoginPage from '../src/app/login/page';

let mockSearch = '';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

const stableAuth = {
  loading: false,
  wakingUp: false,
  me: null,
  setSessionTokens: vi.fn(),
  logout: vi.fn(),
};

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('TenantLoginPage password-first & OTP toggle', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockSearch = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('renders email+password login and owner/employee selection without master link', () => {
    render(<TenantLoginPage />);

    expect(screen.getByText('Counter Desk')).toBeTruthy();
    expect(screen.getByText('Appointments, customers, and service cards for your shop.')).toBeTruthy();
    expect(screen.getByLabelText(/email or phone/i)).toBeTruthy();
    expect(screen.getByLabelText(/password/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeTruthy();

    expect(screen.getByRole('link', { name: /continue as shop owner/i }).getAttribute('href')).toBe(
      '/login?type=owner',
    );
    expect(screen.getByRole('link', { name: /continue as employee/i }).getAttribute('href')).toBe(
      '/login?type=employee',
    );
    expect(screen.queryByText(/continue as admin/i)).toBeNull();
    expect(screen.queryByText(/master/i)).toBeNull();
  });

  it('renders employee helper copy and password form when ?type=employee is selected', () => {
    mockSearch = 'type=employee';
    render(<TenantLoginPage />);

    expect(
      screen.getByRole('heading', { name: 'Employee & Technician sign in' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Use the mobile number or email invited by your shop owner.'),
    ).toBeTruthy();
    expect(screen.getByLabelText(/phone or email/i)).toBeTruthy();
    expect(screen.getByLabelText(/password/i)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /create workspace/i })).toBeNull();
  });

  it('supports switching to phone OTP with +91, 24s countdown, and 6-digit paste for ?type=owner', async () => {
    mockSearch = 'type=owner';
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

    expect(screen.getByRole('heading', { name: 'Shop Owner sign in' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /sign in with otp instead/i }));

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

  it('provides Sign in and Create Workspace tabs on Shop Owner portal, and Join Workspace on Employee portal without Forgot Password', () => {
    mockSearch = 'type=owner';
    render(<TenantLoginPage />);

    expect(screen.getByRole('tab', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Create Workspace' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Forgot Password' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Create Workspace' }));
    expect(screen.getByRole('heading', { name: 'Create New Workspace' })).toBeTruthy();
    expect(screen.getByLabelText('Business name')).toBeTruthy();

    cleanup();
    mockSearch = 'type=employee';
    render(<TenantLoginPage />);

    expect(screen.getByRole('tab', { name: 'Employee Login' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Join Workspace' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Forgot Password' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Join Workspace' }));
    expect(screen.getByRole('heading', { name: 'Join Existing Workspace' })).toBeTruthy();
    expect(screen.getByLabelText('Workspace invitation code')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /create workspace/i })).toBeNull();
  });
});
