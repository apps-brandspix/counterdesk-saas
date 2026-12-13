import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TENANT_PERMISSIONS } from '@counterdesk/contracts/permissions';
import { AppShell } from '../src/components/ui/app-shell';
import { formatCount, formatCustomerMeta, formatMoney } from '../src/lib/format';
import type { TenantMeResponse } from '../src/lib/api';

const mockUseAuth = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/today',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => mockUseAuth(),
}));

function makeMe(overrides: Partial<TenantMeResponse> = {}): TenantMeResponse {
  const role = overrides.role ?? 'owner';
  return {
    user: {
      id: 'u1',
      name: 'Rajesh S',
      email: 'owner@srimobile.local',
      phone_e164: '+919876543210',
      mfa_enabled: false,
    },
    memberships: [
      {
        id: 'm1',
        tenant_id: 't1',
        tenant_name: 'Sri Mobile Care',
        tenant_status: 'trial',
        role,
      },
    ],
    active_tenant: {
      id: 't1',
      name: 'Sri Mobile Care',
      card_prefix: 'RC',
      country_code: '91',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      status: 'trial',
      trial_ends_at: new Date(Date.now() + 10 * 86400 * 1000).toISOString(),
      settings: {},
    },
    preset: {
      key: 'mobile_repair',
      label: 'Mobile repair',
      practitioner_label: 'Technician',
      card_label: 'Repair card',
      item_label: 'Device and IMEI',
      issue_label: 'Issue or fault',
      search_hint: 'Search card no., name or device and IMEI',
      card_prefix: 'RC',
      services: ['Screen replacement'],
      card_statuses: [
        { key: 'new', label: 'Received' },
        { key: 'working', label: 'Diagnosing' },
        { key: 'waiting', label: 'Awaiting parts' },
        { key: 'ready', label: 'Ready for pickup' },
        { key: 'closed', label: 'Delivered' },
      ],
      has_visits: false,
      has_warranty: true,
    },
    plan: {
      code: 'growth',
      name: 'Growth',
      limits: { max_users: 6, max_appointments_per_month: 1500, max_open_cards: 1000 },
      features: {},
    },
    usage: { users: 4, appointments_this_month: 10, open_cards: 3 },
    role,
    permissions: TENANT_PERMISSIONS[role],
    session: { is_read_only: false, impersonated_by: null },
    ...overrides,
  };
}

describe('Phase 5 Tenant UI formatting & RBAC AppShell', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('prevents prototype formatting defects (plurals and trailing dot)', () => {
    expect(formatCount(1, 'card', 'cards')).toBe('1 card');
    expect(formatCount(2, 'record', 'records')).toBe('2 records');
    expect(
      formatCustomerMeta({ visitCount: 1, cardCount: 0, lastVisitAt: null }),
    ).toBe('1 visit · 0 cards');
    expect(formatMoney(160000, 'INR')).toContain('1,600');
  });

  it('shows full business navigation including Billing for Owner, and hides Billing for Manager', () => {
    mockUseAuth.mockReturnValue({
      loading: false,
      me: makeMe({ role: 'owner' }),
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
      switchTenant: vi.fn(),
    });

    render(
      <AppShell title="Business overview">
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getAllByText('Overview').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Today').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Appointments').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Customers').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Service Cards').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Team Management').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Reports').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Billing & Subscription').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Business Settings').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Profile').length).toBeGreaterThanOrEqual(1);

    cleanup();
    mockUseAuth.mockReturnValue({
      loading: false,
      me: makeMe({ role: 'manager' }),
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
      switchTenant: vi.fn(),
    });

    render(
      <AppShell title="Operations overview">
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getAllByText('Overview').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Team Management').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Reports').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Billing & Subscription')).toBeNull();
    expect(screen.queryByText('Business Settings')).toBeNull();
  });

  it('renders employee workstation nav for Staff and hides Customers/management tabs for Practitioner', () => {
    mockUseAuth.mockReturnValue({
      loading: false,
      me: makeMe({ role: 'staff' }),
      theme: 'light',
      setTheme: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
      switchTenant: vi.fn(),
    });

    render(
      <AppShell title="My dashboard">
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getAllByText('My Dashboard').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Today').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Customers').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('My Activity').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Profile').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Billing & Subscription')).toBeNull();
    expect(screen.queryByText('Team Management')).toBeNull();

    cleanup();
    const me = makeMe({
      role: 'practitioner',
      session: { is_read_only: true, impersonated_by: 'admin-1' },
    });
    me.active_tenant!.status = 'suspended';

    mockUseAuth.mockReturnValue({
      loading: false,
      me,
      theme: 'dark',
      setTheme: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
      switchTenant: vi.fn(),
    });

    render(
      <AppShell title="My dashboard">
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getAllByText('My Dashboard').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('My Appointments').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('My Service Cards').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Work Updates').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Customers')).toBeNull();
    expect(screen.queryByText('Billing & Subscription')).toBeNull();
    expect(screen.queryByText('Team Management')).toBeNull();
    expect(screen.getByText(/Support impersonation session active/i)).toBeTruthy();
    expect(screen.getByText(/Workspace suspended — read-only mode/i)).toBeTruthy();
  });
});
