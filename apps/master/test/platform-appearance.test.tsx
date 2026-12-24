import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { TENANT_THEME_PRESETS } from '@counterdesk/ui-tokens';
import MasterPlatformPage from '../src/app/platform/page';
import type { MasterMeResponse } from '../src/lib/admin-api';

vi.mock('next/navigation', () => ({
  usePathname: () => '/platform',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));

const mockAuthedFetch = vi.fn();
const mockSetTheme = vi.fn();
const mockPreviewAccentTheme = vi.fn();
const stableMasterMe: MasterMeResponse = {
  appearance: { theme_key: 'royal_navy' },
  platform_user: {
    id: 'p1',
    email: 'admin@servicecard.app',
    name: 'Platform Admin',
    role: 'super_admin',
    mfa_enabled: true,
    last_login_at: null,
  },
  permissions: PLATFORM_PERMISSIONS.super_admin,
};

const stableMasterAuth = {
  loading: false,
  wakingUp: false,
  bootError: null,
  retryBootstrap: vi.fn(),
  accessToken: 'master-tok',
  me: stableMasterMe,
  theme: 'light' as const,
  setTheme: mockSetTheme,
  accentTheme: 'royal_navy' as const,
  previewAccentTheme: mockPreviewAccentTheme,
  setSessionTokens: vi.fn(),
  logout: vi.fn(),
  authedFetch: mockAuthedFetch,
};

vi.mock('../src/lib/master-auth-context', () => ({
  useMasterAuth: () => stableMasterAuth,
}));

describe('Master Platform Appearance & 5-Theme Selector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthedFetch.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === '/admin/v1/appearance' && (!opts?.method || opts.method === 'GET')) {
        return { theme_key: 'royal_navy' };
      }
      if (path === '/admin/v1/business-types') return { items: [] };
      if (path === '/admin/v1/feature-flags') return { items: [] };
      if (path === '/admin/v1/announcements') return { items: [] };
      return { theme_key: 'amethyst_plum' };
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders all 5 presets and saves selected appearance to PATCH /admin/v1/appearance', async () => {
    render(<MasterPlatformPage />);

    await waitFor(() => {
      expect(screen.getByText('Master Console appearance & color theme')).toBeTruthy();
    });

    for (const preset of TENANT_THEME_PRESETS) {
      expect(
        screen.getByRole('radio', { name: new RegExp(preset.label, 'i') }),
      ).toBeTruthy();
    }

    fireEvent.click(screen.getByRole('button', { name: /Amethyst Studio Dark theme/i }));
    expect(mockPreviewAccentTheme).toHaveBeenCalledWith('amethyst_plum', { persist: false });
    expect(mockSetTheme).toHaveBeenCalledWith('dark');

    fireEvent.click(screen.getByRole('button', { name: /Save appearance/i }));

    await waitFor(() => {
      expect(mockAuthedFetch).toHaveBeenCalledWith(
        '/admin/v1/appearance',
        expect.objectContaining({
          method: 'PATCH',
          body: { theme_key: 'amethyst_plum' },
        }),
      );
    });
  });
});
