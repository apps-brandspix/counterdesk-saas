import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { AppShell, TenantShellProvider } from '../src/components/ui/app-shell';

let mockPath = '/today';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPath,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const stableAuth = {
  loading: false,
  accessToken: 'tok',
  theme: 'light' as const,
  setTheme: vi.fn(),
  logout: vi.fn(),
  exitImpersonation: vi.fn(),
  switchTenant: vi.fn(),
  authedFetch: vi.fn(),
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

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('TenantShellProvider persistent shell (F-27)', () => {
  afterEach(() => {
    cleanup();
  });

  it('keeps the sidebar nav DOM node mounted when switching routes', () => {
    mockPath = '/today';
    const { rerender } = render(
      <TenantShellProvider>
        <AppShell title="Today">
          <div>Today content</div>
        </AppShell>
      </TenantShellProvider>,
    );

    const navBefore = screen.getByLabelText('Primary navigation');
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();

    mockPath = '/bookings';
    rerender(
      <TenantShellProvider>
        <AppShell title="Bookings">
          <div>Bookings content</div>
        </AppShell>
      </TenantShellProvider>,
    );

    const navAfter = screen.getByLabelText('Primary navigation');
    expect(navAfter).toBe(navBefore);
    expect(screen.getByRole('heading', { name: 'Bookings' })).toBeTruthy();
  });
});
