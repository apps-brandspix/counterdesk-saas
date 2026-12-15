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
  me: null,
  setSessionTokens: vi.fn(),
};

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('TenantLoginPage welcome cards & C1 OTP (F-13)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockSearch = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('renders three account selection cards by default at /login', () => {
    render(<TenantLoginPage />);

    expect(screen.getByText('Counter Desk')).toBeTruthy();
    expect(screen.getByText('One platform. Everything your business needs.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Welcome to Counter Desk' })).toBeTruthy();
    expect(screen.getByText('Choose how you want to sign in.')).toBeTruthy();

    expect(screen.getByRole('heading', { name: 'Shop Owner' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Employee / Technician' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Master Admin' })).toBeTruthy();

    expect(screen.getByRole('link', { name: /continue as shop owner/i }).getAttribute('href')).toBe(
      '/login?type=owner',
    );
    expect(screen.getByRole('link', { name: /continue as employee/i }).getAttribute('href')).toBe(
      '/login?type=employee',
    );
    expect(screen.getByRole('link', { name: /continue as admin/i }).getAttribute('href')).toBe(
      '/admin/login',
    );
  });

  it('renders employee helper copy when ?type=employee is selected', () => {
    mockSearch = 'type=employee';
    render(<TenantLoginPage />);

    expect(
      screen.getByRole('heading', { name: 'Employee & Technician sign in' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Use the mobile number or email invited by your shop owner.'),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: /create workspace/i })).toBeNull();
  });

  it('defaults to phone OTP with +91, starts 24s countdown, and supports 6-digit paste for ?type=owner', async () => {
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

  it('provides Create Workspace and Forgot Password tabs on Shop Owner portal, and Join Workspace on Employee portal', () => {
    mockSearch = 'type=owner';
    render(<TenantLoginPage />);

    expect(screen.getByRole('tab', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Create Workspace' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Forgot Password' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Create Workspace' }));
    expect(screen.getByRole('heading', { name: 'Create New Workspace' })).toBeTruthy();
    expect(screen.getByLabelText('Business name')).toBeTruthy();

    cleanup();
    mockSearch = 'type=employee';
    render(<TenantLoginPage />);

    expect(screen.getByRole('tab', { name: 'Employee Login' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Join Workspace' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Forgot Password' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Join Workspace' }));
    expect(screen.getByRole('heading', { name: 'Join Existing Workspace' })).toBeTruthy();
    expect(screen.getByLabelText('Workspace invitation code')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /create workspace/i })).toBeNull();
  });
});
