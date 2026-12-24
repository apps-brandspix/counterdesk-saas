import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_PERMISSIONS } from '@counterdesk/contracts/permissions';
import MasterLoginPage from '../src/app/login/page';
import { MasterShell } from '../src/components/master-shell';
import { getMasterWorkspaceConfig } from '../src/components/workspaces/master-nav';
import {
  MasterApiError,
  getFriendlyMasterErrorMessage,
  masterRequest,
  type MasterMeResponse,
} from '../src/lib/admin-api';
import {
  buildMasterLoginRedirectUrl,
  canAccessMasterRoute,
  getMasterHomeRoute,
  isSafeMasterNextPath,
} from '../src/lib/master-routing';
import { buildCspHeader } from '../src/middleware';

const mockReplace = vi.fn();
const mockPush = vi.fn();
let mockPathname = '/tenants';
let mockSearch = '';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

const mockUseMasterAuth = vi.fn();

vi.mock('../src/lib/master-auth-context', () => ({
  useMasterAuth: () => mockUseMasterAuth(),
}));

function makeMasterMe(role: MasterMeResponse['platform_user']['role'] = 'super_admin'): MasterMeResponse {
  return {
    platform_user: {
      id: 'p1',
      email: 'admin@counterdesk.local',
      name: 'Platform Admin',
      role,
      mfa_enabled: true,
      last_login_at: null,
    },
    permissions: PLATFORM_PERMISSIONS[role],
  };
}

describe('Master route guards, CSP, login, and friendly errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/tenants';
    mockSearch = '';
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('builds normalized CSP connect-src in production and dev', () => {
    const prodCsp = buildCspHeader({
      nonce: 'n1',
      isDev: false,
      connectOrigin: 'https://servicecard-api.onrender.com/',
    });
    expect(prodCsp).toContain("connect-src 'self' https://servicecard-api.onrender.com;");
    expect(prodCsp).not.toContain("'unsafe-eval'");

    const devCsp = buildCspHeader({
      nonce: 'n2',
      isDev: true,
      connectOrigin: 'http://localhost:4000',
    });
    expect(devCsp).toContain("connect-src 'self' http://localhost:4000 http://127.0.0.1:4000");
  });

  it('validates safe next paths, builds login redirects, and maps platform roles to nav', () => {
    expect(isSafeMasterNextPath('/tenants/123')).toBe('/tenants/123');
    expect(isSafeMasterNextPath('//evil.com')).toBeNull();
    expect(isSafeMasterNextPath('/login')).toBeNull();
    expect(buildMasterLoginRedirectUrl('/tenants/123')).toBe('/login?next=%2Ftenants%2F123');

    for (const role of ['super_admin', 'support', 'finance'] as const) {
      expect(getMasterHomeRoute(role)).toBe('/overview');
      expect(canAccessMasterRoute(role, '/overview')).toBe(true);
      expect(canAccessMasterRoute(role, '/tenants')).toBe(true);
      expect(getMasterWorkspaceConfig(role).nav.map((i) => i.href)).toEqual([
        '/overview',
        '/tenants',
        '/billing',
        '/platform',
        '/team',
      ]);
    }
  });

  it('redirects logged-out users to /login?next= from MasterShell', () => {
    mockPathname = '/tenants/t1';
    mockUseMasterAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      bootError: null,
      retryBootstrap: vi.fn(),
      me: null,
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MasterShell title="Tenant detail">
        <div>Secret tenant detail</div>
      </MasterShell>,
    );

    expect(mockReplace).toHaveBeenCalledWith('/login?next=%2Ftenants%2Ft1');
    expect(screen.queryByText('Secret tenant detail')).toBeNull();
  });

  it('redirects logged-in master admin visiting /login to /overview', () => {
    mockUseMasterAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      me: makeMasterMe('super_admin'),
      setSessionTokens: vi.fn(),
      logout: vi.fn(),
    });

    render(<MasterLoginPage />);
    expect(mockReplace).toHaveBeenCalledWith('/overview');
  });

  it('logs in via /admin/v1/auth/login and shows friendly errors on invalid credentials or network failure', async () => {
    const setSessionTokens = vi.fn().mockResolvedValue(makeMasterMe('super_admin'));
    mockUseMasterAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      me: null,
      setSessionTokens,
      logout: vi.fn(),
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: 'invalid_credentials', message: 'Invalid email or password' } }),
          { status: 401, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    render(<MasterLoginPage />);
    fireEvent.change(screen.getByLabelText(/staff email/i), {
      target: { value: 'owner@srimobile.local' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'wrongpass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/incorrect email or password/i);
    });

    expect(getFriendlyMasterErrorMessage(new TypeError('Failed to fetch'))).toMatch(
      /unable to connect to the server/i,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            mfa_required: false,
            mfa_setup_required: false,
            access_token: 'm-acc',
            refresh_token: 'm-ref',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    fireEvent.change(screen.getByLabelText(/staff email/i), {
      target: { value: 'admin@counterdesk.local' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'MasterPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(setSessionTokens).toHaveBeenCalledWith({
        accessToken: 'm-acc',
        refreshToken: 'm-ref',
      });
      expect(mockReplace).toHaveBeenCalledWith('/overview');
    });
  });

  it('guides first-time admin through mandatory TOTP QR setup and 8 recovery codes', async () => {
    const setSessionTokens = vi.fn().mockResolvedValue(makeMasterMe('super_admin'));
    mockUseMasterAuth.mockReturnValue({
      loading: false,
      wakingUp: false,
      me: null,
      setSessionTokens,
      logout: vi.fn(),
    });

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              mfa_required: true,
              mfa_setup_required: true,
              access_token: 'mfa-pending-1',
              refresh_token: null,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              secret: 'JBSWY3DPEHPK3PXP',
              otpauth_uri: 'otpauth://totp/ServiceCard%20Master:admin@servicecard.app?secret=JBSWY3DPEHPK3PXP',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              access_token: 'full-master-acc',
              refresh_token: 'full-master-ref',
              recovery_codes: ['AAAA-1111', 'BBBB-2222', 'CCCC-3333', 'DDDD-4444', 'EEEE-5555', 'FFFF-6666', 'GGGG-7777', 'HHHH-8888'],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        ),
    );

    render(<MasterLoginPage />);
    expect(screen.queryByLabelText(/authenticator code/i)).toBeNull();
    expect(screen.queryByLabelText(/6-digit totp code/i)).toBeNull();
    fireEvent.change(screen.getByLabelText(/staff email/i), {
      target: { value: 'admin@servicecard.app' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'StrongBootstrapPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeTruthy();
      expect(screen.getByAltText('TOTP authenticator QR code')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/6-digit totp code/i), {
      target: { value: '654321' },
    });
    fireEvent.click(screen.getByRole('button', { name: /verify mfa/i }));

    await waitFor(() => {
      expect(screen.getByText(/save your 8 one-time recovery codes/i)).toBeTruthy();
      expect(screen.getByText('AAAA-1111')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /continue to master console/i }));

    await waitFor(() => {
      expect(setSessionTokens).toHaveBeenCalledWith({
        accessToken: 'full-master-acc',
        refreshToken: 'full-master-ref',
      });
      expect(mockReplace).toHaveBeenCalledWith('/overview');
    });
  });

  it('triggers onSlowStart and times out cleanly on cold-start timeout', async () => {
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

    const reqPromise = masterRequest('/admin/v1/auth/login', {
      method: 'POST',
      body: { email: 'admin@counterdesk.local', password: 'password123' },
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
    expect(err).toBeInstanceOf(MasterApiError);
    expect((err as MasterApiError).code).toBe('request_timeout');
    expect(getFriendlyMasterErrorMessage(err)).toMatch(/wake up/i);
  });
});
