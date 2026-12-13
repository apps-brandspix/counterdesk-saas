import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import BookingsPage from '../src/app/bookings/page';

const mockAuthedFetch = vi.fn();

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
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('Bookings fixed week strip & caching (F-06)', () => {
  beforeEach(() => {
    mockAuthedFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps the 7-day strip fixed and does not refetch when clicking another day in the same week', async () => {
    mockAuthedFetch.mockImplementation(async (path: string) => {
      if (path.startsWith('/api/v1/appointments')) {
        return {
          items: [
            {
              id: 'a1',
              customer_id: 'c1',
              customer_name: 'Priya',
              customer_phone_e164: '+919876543210',
              practitioner_user_id: null,
              practitioner_name: null,
              service: 'Screen replacement',
              starts_at: new Date().toISOString(),
              price_minor: 150000,
              status: 'booked',
              notes: null,
              reminder_opened_at: null,
              version: 1,
            },
          ],
          next_cursor: 'cur-2',
        };
      }
      return { items: [] };
    });

    render(<BookingsPage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /load more/i })).toBeTruthy();
    });

    const initialCalls = mockAuthedFetch.mock.calls.length;
    const stripButtons = screen
      .getAllByRole('button')
      .filter((b) => /^\w{3}\d{1,2}\d+$/.test(b.textContent ?? ''));
    expect(stripButtons).toHaveLength(7);

    // Click a different day in the same week
    const targetBtn = stripButtons[0]!;
    fireEvent.click(targetBtn);

    // No additional appointments/customers/team requests fired
    expect(mockAuthedFetch).toHaveBeenCalledTimes(initialCalls);
  });
});
