import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import BookingsPage from '../src/app/bookings/page';

const mockAuthedFetch = vi.fn();
const mockReplace = vi.fn();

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
    preset: {
      key: 'mobile_repair',
      label: 'Mobile repair',
      practitioner_label: 'Technician',
      card_label: 'Repair card',
      item_label: 'Device & IMEI',
      issue_label: 'Reported issue',
      search_hint: 'Search card, customer, device or IMEI',
      card_prefix: 'RC',
      services: ['Screen replacement'],
      card_statuses: [
        { key: 'new' as const, label: 'Received' },
        { key: 'working' as const, label: 'Diagnosing' },
        { key: 'waiting' as const, label: 'Awaiting parts' },
        { key: 'ready' as const, label: 'Ready for pickup' },
        { key: 'closed' as const, label: 'Delivered' },
      ],
      has_visits: false,
      has_warranty: true,
    },
    plan: { code: 'growth', name: 'Growth', limits: { max_users: 6, max_appointments_per_month: 1500, max_open_cards: 1000 }, features: {} },
    usage: { users: 1, appointments_this_month: 0, open_cards: 0 },
    role: 'owner' as const,
    permissions: TENANT_PERMISSIONS.owner,
    session: { is_read_only: false, impersonated_by: null },
  },
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/bookings',
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams('new=1'),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('?new=1 modal initialization (F-08)', () => {
  beforeEach(() => {
    mockAuthedFetch.mockReset();
    mockReplace.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('initializes service and customer via openCreateModal and removes ?new=1 from URL', async () => {
    mockAuthedFetch.mockImplementation(async (path: string) => {
      if (path.startsWith('/api/v1/customers')) {
        return { items: [{ id: 'cust-1', name: 'Priya', phone_e164: '+919876543210' }] };
      }
      return { items: [] };
    });

    render(<BookingsPage />);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeTruthy();
    });

    const serviceInput = screen.getByLabelText('Service') as HTMLInputElement;
    expect(serviceInput.value).toBe('Screen replacement');
    expect(mockReplace).toHaveBeenCalledWith('/bookings');
  });
});
