import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import CustomersPage from '../src/app/customers/page';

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
    preset: null,
    plan: { code: 'growth', name: 'Growth', limits: { max_users: 6, max_appointments_per_month: 1500, max_open_cards: 1000 }, features: {} },
    usage: { users: 1, appointments_this_month: 0, open_cards: 0 },
    role: 'owner' as const,
    permissions: TENANT_PERMISSIONS.owner,
    session: { is_read_only: false, impersonated_by: null },
  },
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/customers',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('Idempotency-Key stability on retry (F-04)', () => {
  beforeEach(() => {
    mockAuthedFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('reuses the exact same Idempotency-Key when retrying a failed customer POST', async () => {
    mockAuthedFetch
      .mockResolvedValueOnce({ items: [] }) // initial GET
      .mockRejectedValueOnce(new Error('Network timeout')) // first POST fails
      .mockResolvedValueOnce({ id: 'cust-1' }) // retry POST succeeds
      .mockResolvedValueOnce({ items: [] }); // reload GET

    render(<CustomersPage />);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /new customer/i }).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /new customer/i })[0]!);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Priya' } });
    fireEvent.change(screen.getByLabelText('WhatsApp number'), {
      target: { value: '+919876543210' },
    });

    const saveBtn = screen.getByRole('button', { name: /save customer/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText('Network timeout')).toBeTruthy();
    });

    fireEvent.click(saveBtn);

    await waitFor(() => {
      const postCalls = mockAuthedFetch.mock.calls.filter(
        (c) => c[0] === '/api/v1/customers' && (c[1] as { method?: string } | undefined)?.method === 'POST',
      );
      expect(postCalls).toHaveLength(2);
      const key1 = (postCalls[0]?.[1] as { idempotencyKey?: string }).idempotencyKey;
      const key2 = (postCalls[1]?.[1] as { idempotencyKey?: string }).idempotencyKey;
      expect(key1).toBeTruthy();
      expect(key1).toBe(key2);
    });
  });
});
