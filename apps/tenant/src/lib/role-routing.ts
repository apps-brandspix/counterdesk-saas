import type { TenantRole } from '@counterdesk/contracts/permissions';

export type TenantWorkspaceHome = '/today';

export function isBusinessManagerRole(role: TenantRole): boolean {
  return role === 'owner' || role === 'manager';
}

export function isEmployeeRole(role: TenantRole): boolean {
  return role === 'staff' || role === 'practitioner';
}

export function getHomeRouteForRole(_role: TenantRole): TenantWorkspaceHome {
  return '/today';
}

export interface TenantWorkspaceLinks {
  home: string;
  today: string;
  appointments: string;
  customers: string;
  cards: string;
  settings: string;
}

export function getWorkspaceLinks(_role: TenantRole): TenantWorkspaceLinks {
  return {
    home: '/today',
    today: '/today',
    appointments: '/bookings',
    customers: '/customers',
    cards: '/cards',
    settings: '/shop',
  };
}
