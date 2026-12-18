import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import CardsPage from '../src/app/cards/page';
import { CustomerCombobox } from '../src/components/ui/customer-combobox';

const mockAuthedFetch = vi.fn();
const mockSetTheme = vi.fn();
const mockLogout = vi.fn();
const mockSwitchTenant = vi.fn();

const practitionerMe = {
  user: { id: 'u1', name: 'User', email: null, phone_e164: '+919876543210', mfa_enabled: false },
  memberships: [],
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
  plan: null,
  usage: { users: 1, appointments_this_month: 0, open_cards: 0 },
  role: 'practitioner' as const,
  permissions: TENANT_PERMISSIONS.practitioner,
  session: { is_read_only: false, impersonated_by: null },
};

const stableAuth = {
  loading: false,
  accessToken: 'tok',
  theme: 'light' as const,
  setTheme: mockSetTheme,
  logout: mockLogout,
  switchTenant: mockSwitchTenant,
  authedFetch: mockAuthedFetch,
  me: practitionerMe,
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/cards',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('Practitioner New card & CustomerCombobox (F-11)', () => {
  beforeEach(() => {
    mockAuthedFetch.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('shows New card for employee with customers.view and never renders Customer UUID input', async () => {
    mockAuthedFetch.mockResolvedValue({ items: [] });

    render(<CardsPage />);

    await waitFor(() => {
      expect(screen.getByText(/no service cards found/i)).toBeTruthy();
    });

    expect(screen.getAllByRole('button', { name: /new card/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByPlaceholderText(/customer uuid/i)).toBeNull();
  });

  it('CustomerCombobox queries /api/v1/customers?q= and selects a customer', async () => {
    vi.useFakeTimers();
    mockAuthedFetch.mockResolvedValue({
      items: [{ id: 'c-99', name: 'Kiran Rao', phone_e164: '+919811122233' }],
    });
    const onChange = vi.fn();

    render(<CustomerCombobox id="cust" value="" onChange={onChange} />);

    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Kiran' } });

    await act(async () => {
      vi.advanceTimersByTime(250);
      await Promise.resolve();
    });

    expect(mockAuthedFetch).toHaveBeenCalledWith('/api/v1/customers?q=Kiran&limit=20', {
      signal: expect.any(AbortSignal),
    });

    fireEvent.click(screen.getByText('Kiran Rao'));
    expect(onChange).toHaveBeenCalledWith('c-99');
  });
});
