import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_PERMISSIONS } from '@counterdesk/contracts/permissions';
import MasterTeamAuditPage from '../src/app/team/page';
import MasterPlatformPage from '../src/app/platform/page';
import type { MasterMeResponse } from '../src/lib/admin-api';

let mockPath = '/team';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPath,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));

const mockAuthedFetch = vi.fn();

const stableMe: MasterMeResponse = {
  appearance: { theme_key: 'royal_navy' },
  security: { master_otp_required: true },
  platform_user: {
    id: 'p1',
    email: 'owner@servicecard.app',
    name: 'Primary Super Admin',
    role: 'super_admin',
    mfa_enabled: true,
    mfa_required: true,
    last_login_at: null,
  },
  permissions: PLATFORM_PERMISSIONS.super_admin,
};

const stableAuth = {
  loading: false,
  wakingUp: false,
  bootError: null,
  retryBootstrap: vi.fn(),
  accessToken: 'master-tok',
  me: stableMe,
  theme: 'light' as const,
  setTheme: vi.fn(),
  accentTheme: 'royal_navy' as const,
  previewAccentTheme: vi.fn(),
  setSessionTokens: vi.fn(),
  logout: vi.fn(),
  authedFetch: mockAuthedFetch,
};

vi.mock('../src/lib/master-auth-context', () => ({
  useMasterAuth: () => stableAuth,
}));

describe('Master OTP ON/OFF switches in /team and /platform', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPath = '/team';
    mockAuthedFetch.mockImplementation(async (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/admin/v1/platform-users' && (!opts?.method || opts.method === 'GET')) {
        return {
          items: [
            {
              id: 'p1',
              email: 'owner@servicecard.app',
              name: 'Primary Super Admin',
              role: 'super_admin',
              totp_enabled: true,
              mfa_required: true,
              is_active: true,
              created_at: '2026-12-20T00:00:00.000Z',
            },
            {
              id: 'p2',
              email: 'client@servicecard.app',
              name: 'Client Co-Admin',
              role: 'support',
              totp_enabled: false,
              mfa_required: true,
              is_active: true,
              created_at: '2026-12-21T00:00:00.000Z',
            },
          ],
        };
      }
      if (path.startsWith('/admin/v1/audit-log')) return { items: [] };
      if (path === '/admin/v1/security' && (!opts?.method || opts.method === 'GET')) {
        return { master_otp_required: true };
      }
      if (path === '/admin/v1/security' && opts?.method === 'PATCH') {
        return { master_otp_required: Boolean(opts.body?.['master_otp_required']) };
      }
      if (path.startsWith('/admin/v1/platform-users/') && opts?.method === 'PATCH') {
        return { ok: true };
      }
      if (path === '/admin/v1/appearance') return { theme_key: 'royal_navy' };
      if (path === '/admin/v1/business-types') return { items: [] };
      if (path === '/admin/v1/feature-flags') return { items: [] };
      if (path === '/admin/v1/announcements') return { items: [] };
      return { ok: true };
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('toggles global Master OTP policy and per-account OTP login in /team', async () => {
    render(<MasterTeamAuditPage />);

    await waitFor(() => {
      expect(screen.getByText('Master OTP Login Policy')).toBeTruthy();
      expect(screen.getByText('Client Co-Admin')).toBeTruthy();
    });

    const perUserToggleButtons = screen.getAllByRole('button', { name: /Turn OTP OFF/i });
    expect(perUserToggleButtons).toHaveLength(2);
    fireEvent.click(perUserToggleButtons[1]!);

    await waitFor(() => {
      expect(mockAuthedFetch).toHaveBeenCalledWith(
        '/admin/v1/platform-users/p2',
        expect.objectContaining({
          method: 'PATCH',
          body: { mfa_required: false },
        }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Turn Master OTP OFF/i }));

    await waitFor(() => {
      expect(mockAuthedFetch).toHaveBeenCalledWith(
        '/admin/v1/security',
        expect.objectContaining({
          method: 'PATCH',
          body: { master_otp_required: false },
        }),
      );
    });
  });

  it('toggles Master Sign-In OTP Policy in /platform', async () => {
    mockPath = '/platform';
    render(<MasterPlatformPage />);

    await waitFor(() => {
      expect(screen.getByText('Master Sign-In OTP Policy')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Turn Master OTP OFF/i }));

    await waitFor(() => {
      expect(mockAuthedFetch).toHaveBeenCalledWith(
        '/admin/v1/security',
        expect.objectContaining({
          method: 'PATCH',
          body: { master_otp_required: false },
        }),
      );
    });
  });
});
