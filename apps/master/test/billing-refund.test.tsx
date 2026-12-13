import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MasterBillingPage from '../src/app/billing/page';

const mockAuthedFetch = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/billing',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('../src/lib/master-auth-context', () => ({
  useMasterAuth: () => ({
    loading: false,
    theme: 'system',
    setTheme: vi.fn(),
    logout: vi.fn(),
    authedFetch: mockAuthedFetch,
    me: {
      platform_user: {
        id: 'p1',
        email: 'finance@counterdesk.in',
        name: 'Finance',
        role: 'super_admin',
        mfa_enabled: true,
        last_login_at: null,
      },
      permissions: {},
    },
  }),
}));

describe('MasterBillingPage refund confirmation (F-09)', () => {
  beforeEach(() => {
    mockAuthedFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('requires amount, reason, and explicit confirmation before issuing a refund', async () => {
    mockAuthedFetch.mockImplementation(async (path: string) => {
      if (path === '/admin/v1/invoices') {
        return {
          items: [
            {
              id: 'inv-1',
              number: 'INV-1001',
              tenant_name: 'Sri Mobile Care',
              total_minor: 99950,
              currency: 'INR',
              status: 'paid',
            },
          ],
        };
      }
      return { items: [] };
    });

    render(<MasterBillingPage />);

    await waitFor(() => {
      expect(screen.getByText('INV-1001')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Refund' }));

    const confirmBtn = screen.getByRole('button', { name: 'Confirm refund' }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    const amountInput = screen.getByLabelText(/refund amount/i) as HTMLInputElement;
    expect(amountInput.value).toBe('999.50');
    fireEvent.change(amountInput, { target: { value: '500.25' } });

    const reasonInput = screen.getByLabelText(/reason/i);
    fireEvent.change(reasonInput, { target: { value: 'Duplicate charge' } });

    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockAuthedFetch).toHaveBeenCalledWith('/admin/v1/invoices/inv-1/refund', {
        method: 'POST',
        body: { amount_minor: 50025, reason: 'Duplicate charge' },
      });
    });
  });
});
