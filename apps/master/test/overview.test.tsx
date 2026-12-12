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

    expect(screen.getAllByText('Overview').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Tenants')).toBeTruthy();
    expect(screen.getByText('Plans & pricing')).toBeTruthy();
    expect(screen.getByText('Platform users')).toBeTruthy();
  });

  it('hides Platform users from support role', () => {
    mockUseMasterAuth.mockReturnValue({
      loading: false,
      me: makeMasterMe('support'),
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
    });

    render(
      <MasterShell title="Overview">
        <div>Metrics</div>
      </MasterShell>,
    );

    expect(screen.getByText('Tenants')).toBeTruthy();
    expect(screen.queryByText('Platform users')).toBeNull();
  });
});
