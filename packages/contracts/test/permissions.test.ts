import { describe, expect, it } from 'vitest';
import { canPlatform, canTenant, getTenantScope } from '../src/permissions.js';

describe('RBAC permission matrix', () => {
  it('allows owner full billing and team management access', () => {
    expect(canTenant('owner', 'billing.manage')).toBe(true);
    expect(canTenant('owner', 'team.manage_roles')).toBe(true);
    expect(canTenant('owner', 'data.export')).toBe(true);
  });

  it('denies billing, settings edit, and role changes to manager', () => {
    expect(canTenant('manager', 'billing.view')).toBe(false);
    expect(canTenant('manager', 'settings.edit')).toBe(false);
    expect(canTenant('manager', 'team.manage_roles')).toBe(false);
    expect(canTenant('manager', 'reports.export_csv')).toBe(false);
  });

  it('restricts staff from deletes, reports, team, and settings', () => {
    expect(canTenant('staff', 'appointments.create')).toBe(true);
    expect(canTenant('staff', 'customers.create')).toBe(true);
    expect(canTenant('staff', 'appointments.delete')).toBe(false);
    expect(canTenant('staff', 'reports.view')).toBe(false);
  });

  it('scopes practitioner to own records only', () => {
    expect(getTenantScope('practitioner', 'appointments.view')).toBe('own');
    expect(getTenantScope('practitioner', 'cards.change_status')).toBe('own');
    expect(getTenantScope('practitioner', 'customers.delete')).toBe('none');
  });

  it('enforces platform role separation', () => {
    expect(canPlatform('super_admin', 'plans.manage')).toBe(true);
    expect(canPlatform('support', 'tenants.impersonate_readonly')).toBe(true);
    expect(canPlatform('support', 'billing.refund')).toBe(false);
    expect(canPlatform('finance', 'billing.refund')).toBe(true);
    expect(canPlatform('finance', 'tenants.impersonate_readonly')).toBe(false);
  });
});
