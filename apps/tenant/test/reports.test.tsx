import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import ReportsPage from '../src/app/reports/page';

const mockAuthedFetch = vi.fn();

const stableAuth = {
  loading: false,
  accessToken: 'tok',
  theme: 'light' as const,
  setTheme: vi.fn(),
  logout: vi.fn(),
  exitImpersonation: vi.fn(),
  switchTenant: vi.fn(),
  authedFetch: mockAuthedFetch,
  me: {
    user: { id: 'u1', name: 'Owner', email: null, phone_e164: '+919876543210', mfa_enabled: false },
    memberships: [],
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
    plan: null,
    usage: { users: 1, appointments_this_month: 0, open_cards: 0 },
    role: 'owner' as const,
    permissions: TENANT_PERMISSIONS.owner,
    session: { is_read_only: false, impersonated_by: null },
  },
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/reports',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('ReportsPage formatting & date range (F-14)', () => {
  beforeEach(() => {
    mockAuthedFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('formats _minor money columns as currency and includes date range in API & CSV requests', async () => {
    mockAuthedFetch
      .mockResolvedValueOnce({
        items: [{ customer: 'Priya', balance_minor: 160000 }],
      })
      .mockResolvedValueOnce('customer,balance_minor\nPriya,160000');

    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:mock'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    render(<ReportsPage />);

    await waitFor(() => {
      expect(screen.getByText('Priya')).toBeTruthy();
    });

    expect(screen.getByText(/1,600/)).toBeTruthy();
    expect(screen.queryByText('160000')).toBeNull();
    expect(mockAuthedFetch.mock.calls[0]?.[0]).toMatch(/\/api\/v1\/reports\/pending_dues\?from=.*&to=.*/);

    fireEvent.click(screen.getByRole('button', { name: /export csv/i }));

    await waitFor(() => {
      expect(mockAuthedFetch.mock.calls[1]?.[0]).toMatch(
        /\/api\/v1\/reports\/pending_dues\?format=csv&from=.*&to=.*/,
      );
    });
  });
});
