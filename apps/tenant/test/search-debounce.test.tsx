import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import CustomersPage from '../src/app/customers/page';

const mockAuthedFetch = vi.fn();

const stableAuth = {
  loading: false,
  accessToken: 'tok',
  theme: 'light' as const,
  setTheme: vi.fn(),
  logout: vi.fn(),
  switchTenant: vi.fn(),
  authedFetch: mockAuthedFetch,
  me: {
    user: { id: 'u1', name: 'Owner', email: null, phone_e164: '+919876543210', mfa_enabled: false },
    memberships: [{ id: 'm1', tenant_id: 't1', tenant_name: 'Shop', tenant_status: 'active', role: 'owner' as const }],
    active_tenant: {
      id: 't1',
      name: 'Shop',
      card_prefix: 'RC',
      country_code: '91',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      status: 'active' as const,
      trial_ends_at: null,
      settings: {},
    },
    preset: null,
    plan: { code: 'growth', name: 'Growth', limits: { max_users: 6, max_appointments_per_month: 1500, max_open_cards: 1000 }, features: {} },
    usage: { users: 1, appointments_this_month: 0, open_cards: 0 },
    role: 'owner' as const,
    permissions: TENANT_PERMISSIONS.owner,
    session: { is_read_only: false, impersonated_by: null },
  },
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/customers',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('Search debouncing & previous-data retention (F-10)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockAuthedFetch.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('debounces search by 300ms and keeps previous rows visible while refetching', async () => {
    mockAuthedFetch.mockResolvedValue({
      items: [
        {
          id: 'c1',
          name: 'Priya Nair',
          phone_e164: '+919876543210',
          visit_count: 2,
          card_count: 1,
          last_visit_at: null,
          balance_due_minor: 0,
        },
      ],
    });

    render(<CustomersPage />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText('Priya Nair')).toBeTruthy();
    expect(mockAuthedFetch).toHaveBeenCalledTimes(1);

    const search = screen.getByLabelText('Search customers');
    fireEvent.change(search, { target: { value: 'a' } });
    fireEvent.change(search, { target: { value: 'an' } });
    fireEvent.change(search, { target: { value: 'ani' } });

    // Not fired yet before 300ms
    expect(mockAuthedFetch).toHaveBeenCalledTimes(1);
    // Previous data still visible
    expect(screen.getByText('Priya Nair')).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
    });

    expect(mockAuthedFetch).toHaveBeenCalledTimes(2);
    expect(mockAuthedFetch.mock.calls[1]?.[0]).toBe('/api/v1/customers?q=ani');
  });
});
