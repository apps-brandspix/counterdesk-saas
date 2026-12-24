import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import TenantLoginPage from '../src/app/login/page';
import { BUSINESS_PRESET_OPTIONS } from '../src/components/auth/owner-auth-portal';
import { AppShell } from '../src/components/ui/app-shell';
import { getTenantWorkspaceConfig } from '../src/components/workspaces/workspace-nav';
import {
  ApiClientError,
  apiRequest,
  getFriendlyTenantErrorMessage,
  type TenantMeResponse,
} from '../src/lib/api';
import {
  buildLoginRedirectUrl,
  canAccessTenantRoute,
  getHomeRouteForRole,
  isSafeNextPath,
} from '../src/lib/role-routing';

const mockReplace = vi.fn();
const mockPush = vi.fn();
let mockPathname = '/today';
let mockSearch = '';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

const mockUseAuth = vi.fn();

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => mockUseAuth(),
}));

function makeMe(role: TenantMeResponse['role']): TenantMeResponse {
  return {
    user: {
      id: 'u1',
      name: role === 'owner' ? 'Shop Owner' : 'Shop Employee',
      email: `${role}@shop.local`,
      phone_e164: '+919876543210',
      mfa_enabled: false,
    },
    memberships: [
      {
        id: 'm1',
        tenant_id: 't1',
        tenant_name: 'Sri Mobile',
        tenant_status: 'active',
        role,
      },
    ],
    active_tenant: {
      id: 't1',
      name: 'Sri Mobile',
      card_prefix: 'RC',
      country_code: '91',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      status: 'active',
      trial_ends_at: null,
      settings: {},
    },
    preset: null,
    plan: null,
    usage: { users: 2, appointments_this_month: 5, open_cards: 2 },
    role,
    permissions: TENANT_PERMISSIONS[role],
    session: { is_read_only: false, impersonated_by: null },
  };
}

describe('Tenant route guards & role-to-nav mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/today';
    mockSearch = '';
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('validates safe next paths and builds /login?next= redirect URLs', () => {
    expect(isSafeNextPath('/cards')).toBe('/cards');
    expect(isSafeNextPath('/bookings?date=2026-12-18')).toBe('/bookings?date=2026-12-18');
    expect(isSafeNextPath('//evil.com')).toBeNull();
    expect(isSafeNextPath('https://evil.com')).toBeNull();
    expect(isSafeNextPath('/login')).toBeNull();
    expect(isSafeNextPath('/login?type=owner')).toBeNull();

    expect(buildLoginRedirectUrl('/')).toBe('/login');
    expect(buildLoginRedirectUrl('/shop')).toBe('/login?next=%2Fshop');
    expect(buildLoginRedirectUrl('/cards/123?tab=pay')).toBe(
      '/login?next=%2Fcards%2F123%3Ftab%3Dpay',
    );
  });

  it('maps roles to nav items and route access per packages/contracts/permissions.ts', () => {
    const ownerNav = getTenantWorkspaceConfig('owner').desktopNav.map((n) => n.href);
    expect(ownerNav).toEqual(['/today', '/bookings', '/cards', '/customers', '/shop']);
    expect(canAccessTenantRoute('owner', '/shop')).toBe(true);
    expect(getHomeRouteForRole('owner')).toBe('/today');

    for (const empRole of ['manager', 'staff', 'practitioner'] as const) {
      const empNav = getTenantWorkspaceConfig(empRole).desktopNav.map((n) => n.href);
      expect(empNav).toEqual(['/today', '/bookings', '/cards', '/customers']);
      expect(empNav).not.toContain('/shop');
      expect(canAccessTenantRoute(empRole, '/today')).toBe(true);
      expect(canAccessTenantRoute(empRole, '/bookings')).toBe(true);
      expect(canAccessTenantRoute(empRole, '/cards')).toBe(true);
      expect(canAccessTenantRoute(empRole, '/customers')).toBe(true);
      expect(canAccessTenantRoute(empRole, '/shop')).toBe(false);
    }
  });

  it('redirects logged-out users to /login?next= from protected routes', () => {
    mockPathname = '/cards';
    mockUseAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      bootError: null,
      retryBootstrap: vi.fn(),
      me: null,
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn(),
      exitImpersonation: vi.fn(),
      switchTenant: vi.fn(),
    });

    render(
      <AppShell title="Cards">
        <div>Secret cards</div>
      </AppShell>,
    );

    expect(mockReplace).toHaveBeenCalledWith('/login?next=%2Fcards');
    expect(screen.queryByText('Secret cards')).toBeNull();
  });

  it('renders a clear "No access" screen when an employee visits a forbidden route like /shop', () => {
    mockPathname = '/shop';
    mockUseAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      bootError: null,
      retryBootstrap: vi.fn(),
      me: makeMe('staff'),
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn(),
      exitImpersonation: vi.fn(),
      switchTenant: vi.fn(),
    });

    render(
      <AppShell title="Shop & workspace">
        <div>Shop settings form</div>
      </AppShell>,
    );

    expect(screen.getByRole('heading', { name: /no access/i })).toBeTruthy();
    expect(screen.queryByText('Shop settings form')).toBeNull();
    expect(screen.getByRole('link', { name: /go to today/i }).getAttribute('href')).toBe('/today');
  });

  it('redirects logged-in user visiting /login to their own dashboard (or safe ?next=)', () => {
    mockSearch = 'next=%2Fcards';
    mockUseAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      me: makeMe('owner'),
      setSessionTokens: vi.fn(),
      logout: vi.fn(),
    });

    render(<TenantLoginPage />);
    expect(mockReplace).toHaveBeenCalledWith('/cards');
  });

  it('signs in with email+password on /login, fetches role via setSessionTokens, and redirects to /today', async () => {
    const setSessionTokens = vi.fn().mockResolvedValue(makeMe('staff'));
    mockUseAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      me: null,
      setSessionTokens,
      logout: vi.fn(),
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            needs_onboarding: false,
            access_token: 'acc-1',
            refresh_token: 'ref-1',
            active_tenant_id: 't1',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    mockSearch = 'type=owner';
    render(<TenantLoginPage />);
    fireEvent.change(screen.getByLabelText(/phone or email/i), {
      target: { value: 'staff@shop.local' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(setSessionTokens).toHaveBeenCalledWith({
        accessToken: 'acc-1',
        refreshToken: 'ref-1',
      });
      expect(mockReplace).toHaveBeenCalledWith('/today');
    });
  });

  it('shows friendly errors for wrong password, suspended shop, deactivated employee, and network/CORS failure', async () => {
    expect(
      getFriendlyTenantErrorMessage(
        new ApiClientError(401, { code: 'invalid_credentials', message: 'Invalid credentials' }),
      ),
    ).toMatch(/incorrect email\/phone or password/i);

    expect(
      getFriendlyTenantErrorMessage(
        new ApiClientError(403, { code: 'tenant_suspended', message: 'Workspace is suspended' }),
      ),
    ).toMatch(/suspended/i);

    expect(
      getFriendlyTenantErrorMessage(
        new ApiClientError(401, { code: 'membership_inactive', message: 'Inactive' }),
      ),
    ).toMatch(/deactivated/i);

    expect(getFriendlyTenantErrorMessage(new TypeError('Failed to fetch'))).toMatch(
      /unable to connect to the server/i,
    );

    // Deactivated employee login returning needs_onboarding: true with null tokens
    mockUseAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      me: null,
      setSessionTokens: vi.fn(),
      logout: vi.fn(),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            needs_onboarding: true,
            access_token: null,
            refresh_token: null,
            active_tenant_id: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    mockSearch = 'type=owner';
    render(<TenantLoginPage />);
    fireEvent.change(screen.getByLabelText(/phone or email/i), {
      target: { value: 'deactivated@shop.local' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByText(/deactivated or not added to a shop yet/i)).toBeTruthy();
    });
  });

  it('triggers onSlowStart ("Waking up") and times out cleanly without hanging', async () => {
    vi.useFakeTimers();
    const onSlowStart = vi.fn();

    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      }),
    );

    const reqPromise = apiRequest('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'a@b.com', password: 'password123' },
      slowThresholdMs: 100,
      timeoutMs: 500,
      onSlowStart,
    }).catch((e: unknown) => e);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(onSlowStart).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    const err = await reqPromise;
    expect(err).toBeInstanceOf(ApiClientError);
    expect((err as ApiClientError).code).toBe('request_timeout');
    expect(getFriendlyTenantErrorMessage(err)).toMatch(/wake up/i);
  });

  it('uses backend-valid business_type_key presets for workspace creation', () => {
    expect(BUSINESS_PRESET_OPTIONS.map((o) => o.key)).toEqual([
      'repair',
      'clinic',
      'parlour',
      'other',
    ]);
  });
});
