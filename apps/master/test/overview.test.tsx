import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { MasterShell } from '../src/components/master-shell';
import type { MasterMeResponse } from '../src/lib/admin-api';

const mockUseMasterAuth = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('../src/lib/master-auth-context', () => ({
  useMasterAuth: () => mockUseMasterAuth(),
}));

function makeMasterMe(role: MasterMeResponse['platform_user']['role']): MasterMeResponse {
  return {
    platform_user: {
      id: 'p1',
      email: `${role}@counterdesk.local`,
      name: `Test ${role}`,
      role,
      mfa_enabled: true,
      last_login_at: null,
    },
    permissions: PLATFORM_PERMISSIONS[role],
  };
}

describe('MasterShell RBAC navigation', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows all Master modules for super_admin', () => {
    mockUseMasterAuth.mockReturnValue({
      loading: false,
      me: makeMasterMe('super_admin'),
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    });

    render(
      <MasterShell title="Overview">
        <div>Metrics</div>
      </MasterShell>,
    );

    expect(screen.getAllByText('Platform Overview').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Businesses / Tenants')).toBeTruthy();
    expect(screen.getByText('Platform Users')).toBeTruthy();
    expect(screen.getByText('Plans & Pricing')).toBeTruthy();
    expect(screen.getByText('Subscriptions')).toBeTruthy();
    expect(screen.getByText('Billing & Invoices')).toBeTruthy();
    expect(screen.getByText('Refunds & Coupons')).toBeTruthy();
    expect(screen.getByText('Business Presets')).toBeTruthy();
    expect(screen.getByText('Platform Settings')).toBeTruthy();
    expect(screen.getByText('Audit Logs')).toBeTruthy();
  });

  it('shows separate role-scoped navigation for support and finance roles', () => {
    mockUseMasterAuth.mockReturnValue({
      loading: false,
      me: makeMasterMe('support'),
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    });

    render(
      <MasterShell title="Support overview">
        <div>Metrics</div>
      </MasterShell>,
    );

    expect(screen.getByText('Support Overview')).toBeTruthy();
    expect(screen.getByText('Businesses')).toBeTruthy();
    expect(screen.getByText('Support Notes')).toBeTruthy();
    expect(screen.getByText('Support Activity')).toBeTruthy();
    expect(screen.getByText('Profile')).toBeTruthy();
    expect(screen.queryByText('Platform Users')).toBeNull();
    expect(screen.queryByText('Refunds')).toBeNull();

    cleanup();
    mockUseMasterAuth.mockReturnValue({
      loading: false,
      me: makeMasterMe('finance'),
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    });

    render(
      <MasterShell title="Finance overview">
        <div>Metrics</div>
      </MasterShell>,
    );

    expect(screen.getByText('Finance Overview')).toBeTruthy();
    expect(screen.getByText('Subscriptions')).toBeTruthy();
    expect(screen.getByText('Invoices')).toBeTruthy();
    expect(screen.getByText('Payments')).toBeTruthy();
    expect(screen.getByText('Refunds')).toBeTruthy();
    expect(screen.getByText('Coupons')).toBeTruthy();
    expect(screen.queryByText('Platform Users')).toBeNull();
    expect(screen.queryByText('Businesses')).toBeNull();
  });
});
