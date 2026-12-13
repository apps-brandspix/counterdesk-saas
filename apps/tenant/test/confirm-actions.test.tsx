import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { ConfirmDialog } from '../src/components/ui/primitives';
import TeamPage from '../src/app/team/page';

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
    user: { id: 'u-owner', name: 'Owner', email: null, phone_e164: '+919876543210', mfa_enabled: false },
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
    usage: { users: 2, appointments_this_month: 0, open_cards: 0 },
    role: 'owner' as const,
    permissions: TENANT_PERMISSIONS.owner,
    session: { is_read_only: false, impersonated_by: null },
  },
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/team',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => stableAuth,
}));

describe('ConfirmDialog & destructive confirmations (F-09)', () => {
  beforeEach(() => {
    mockAuthedFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('ConfirmDialog calls onConfirm only when confirmed', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <ConfirmDialog
        open
        title="Delete item?"
        description="This removes 2 records."
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('TeamPage requires confirmation before deactivating a member', async () => {
    mockAuthedFetch.mockResolvedValue({
      items: [
        {
          membership_id: 'm2',
          user_id: 'u-staff',
          name: 'Asha',
          email: null,
          phone_e164: '+919999999999',
          role: 'staff',
          status: 'active',
        },
      ],
    });

    render(<TeamPage />);

    await waitFor(() => {
      expect(screen.getByText('Asha')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(mockAuthedFetch).toHaveBeenCalledTimes(1); // Only GET /api/v1/team

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mockAuthedFetch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    const confirmBtns = screen.getAllByRole('button', { name: 'Deactivate' });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]!);

    await waitFor(() => {
      expect(mockAuthedFetch).toHaveBeenCalledWith('/api/v1/team/u-staff', { method: 'DELETE' });
    });
  });
});
