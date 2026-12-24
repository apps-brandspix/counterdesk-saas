import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { TENANT_THEME_PRESETS } from '@counterdesk/ui-tokens';
import { ServiceCardLogo } from '@counterdesk/ui';
import ShopPage from '../src/app/shop/page';
import type { TenantMeResponse } from '../src/lib/api';

vi.mock('next/navigation', () => ({
  usePathname: () => '/shop',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));

vi.mock('../src/components/install-provider', () => ({
  useInstall: () => ({ canInstall: false, isIosSafari: false, promptInstall: vi.fn() }),
}));

const mockAuthedFetch = vi.fn();
const mockRefreshMe = vi.fn().mockResolvedValue(undefined);
const mockSetTheme = vi.fn();
const mockPreviewAccentTheme = vi.fn();

function makeOwnerMe(): TenantMeResponse {
  return {
    user: {
      id: 'u1',
      name: 'Shop Owner',
      email: 'owner@example.com',
      phone_e164: '+919876543210',
      mfa_enabled: false,
    },
    memberships: [
      {
        id: 'm1',
        tenant_id: 't1',
        tenant_name: 'Royal Repairs',
        tenant_status: 'active',
        role: 'owner',
      },
    ],
    active_tenant: {
      id: 't1',
      name: 'Royal Repairs',
      card_prefix: 'RC',
      country_code: '91',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      status: 'active',
      trial_ends_at: null,
      theme_key: 'royal_navy',
      settings: {
        phone: '+919876543210',
        address: 'MG Road',
        whatsapp_app: 'whatsapp',
        hide_clinic_notes: false,
        theme_key: 'royal_navy',
      },
    },
    preset: {
      key: 'repair',
      label: 'Mobile Repair',
      practitioner_label: 'Technician',
      card_label: 'Repair card',
      item_label: 'Device',
      issue_label: 'Issue',
      search_hint: 'Search IMEI or customer',
      card_prefix: 'RC',
      services: ['Screen'],
      card_statuses: [{ key: 'new', label: 'Received' }],
      has_visits: false,
      has_warranty: true,
    },
    plan: {
      code: 'growth',
      name: 'Growth',
      limits: { max_users: 6, max_appointments_per_month: 1500, max_open_cards: 1000 },
      features: {},
    },
    usage: { users: 1, appointments_this_month: 0, open_cards: 0 },
    role: 'owner',
    session: { is_read_only: false, impersonated_by: null },
    permissions: TENANT_PERMISSIONS.owner,
  };
}

const stableOwnerMe = makeOwnerMe();
const stableAuth = {
  loading: false,
  wakingUp: false,
  bootError: null,
  retryBootstrap: vi.fn(),
  accessToken: 'tok',
  me: stableOwnerMe,
  theme: 'light' as const,
  setTheme: mockSetTheme,
  accentTheme: 'royal_navy' as const,
  previewAccentTheme: mockPreviewAccentTheme,
  setSessionTokens: vi.fn(),
  startImpersonation: vi.fn(),
  exitImpersonation: vi.fn(),
  refreshMe: mockRefreshMe,
  switchTenant: vi.fn(),
  logout: vi.fn(),
  authedFetch: mockAuthedFetch,
};

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('Tenant Shop Appearance & 5-Theme Selector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthedFetch.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === '/api/v1/tenant' && (!opts?.method || opts.method === 'GET')) {
        return {
          name: 'Royal Repairs',
          business_type_key: 'repair',
          card_prefix: 'RC',
          country_code: '91',
          theme_key: 'royal_navy',
          version: 3,
          settings: {
            phone: '+919876543210',
            address: 'MG Road',
            whatsapp_app: 'whatsapp',
            hide_clinic_notes: false,
            theme_key: 'royal_navy',
          },
        };
      }
      if (path === '/api/v1/presets') {
        return { items: [{ key: 'repair', label: 'Mobile Repair' }] };
      }
      if (path === '/api/v1/templates') {
        return { items: [{ key: 'confirm', body: 'Hello {name}', is_custom: false }] };
      }
      return { ok: true };
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders all 5 theme presets with per-theme Light/Dark toggles and saves chosen theme_key', async () => {
    render(<ShopPage />);

    await waitFor(() => {
      expect(screen.getByText('Workspace appearance & color theme')).toBeTruthy();
    });

    for (const preset of TENANT_THEME_PRESETS) {
      expect(
        screen.getByRole('radio', { name: new RegExp(preset.label, 'i') }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: new RegExp(`${preset.label} Dark theme`, 'i') }),
      ).toBeTruthy();
    }

    fireEvent.click(screen.getByRole('button', { name: /Forest Emerald Dark theme/i }));
    expect(mockPreviewAccentTheme).toHaveBeenCalledWith('forest_emerald', { persist: false });
    expect(mockSetTheme).toHaveBeenCalledWith('dark');

    fireEvent.click(screen.getByRole('button', { name: /Save theme & settings/i }));

    await waitFor(() => {
      expect(mockAuthedFetch).toHaveBeenCalledWith(
        '/api/v1/tenant',
        expect.objectContaining({
          method: 'PATCH',
          ifMatch: 3,
          body: expect.objectContaining({
            theme_key: 'forest_emerald',
            settings: expect.objectContaining({ theme_key: 'forest_emerald' }),
          }),
        }),
      );
    });
  });

  it('renders adaptive light and dark SVG brand lockups for ServiceCardLogo tone="auto"', () => {
    const { container } = render(<ServiceCardLogo tone="auto" />);
    const html = container.innerHTML;
    expect(html).toContain('#0B1B55');
    expect(html).toContain('#FFFFFF');
    expect(html).toContain('#8FB0FF');
  });
});
