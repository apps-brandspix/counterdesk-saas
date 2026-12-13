import type { TenantRole } from '@counterdesk/contracts/permissions';

export type TenantWorkspaceHome = '/owner' | '/manager' | '/staff' | '/practitioner';

export function isBusinessManagerRole(role: TenantRole): boolean {
  return role === 'owner' || role === 'manager';
}

export function isEmployeeRole(role: TenantRole): boolean {
  return role === 'staff' || role === 'practitioner';
}

/**
 * Returns the canonical workspace route for an authenticated tenant role.
 * Role is always read from the verified server /api/v1/me response.
 */
export function getHomeRouteForRole(role: TenantRole): TenantWorkspaceHome {
  switch (role) {
    case 'owner':
      return '/owner';
    case 'manager':
      return '/manager';
    case 'staff':
      return '/staff';
    case 'practitioner':
      return '/practitioner';
  }
}

export interface TenantWorkspaceLinks {
  home: TenantWorkspaceHome;
  today: string;
  appointments: string;
  customers: string;
  cards: string;
  team: string;
  reports: string;
  billing: string;
  settings: string;
  updates: string;
  activity: string;
  profile: string;
}

export function getWorkspaceLinks(role: TenantRole): TenantWorkspaceLinks {
  switch (role) {
    case 'owner':
      return {
        home: '/owner',
        today: '/owner/today',
        appointments: '/owner/appointments',
        customers: '/owner/customers',
        cards: '/owner/cards',
        team: '/owner/team',
        reports: '/owner/reports',
        billing: '/owner/billing',
        settings: '/owner/settings',
        updates: '/owner/cards',
        activity: '/owner/today',
        profile: '/owner/profile',
      };
    case 'manager':
      return {
        home: '/manager',
        today: '/manager/today',
        appointments: '/manager/appointments',
        customers: '/manager/customers',
        cards: '/manager/cards',
        team: '/manager/team',
        reports: '/manager/reports',
        billing: '/manager',
        settings: '/manager/profile',
        updates: '/manager/cards',
        activity: '/manager/today',
        profile: '/manager/profile',
      };
    case 'staff':
      return {
        home: '/staff',
        today: '/staff/today',
        appointments: '/staff/appointments',
        customers: '/staff/customers',
        cards: '/staff/cards',
        team: '/staff',
        reports: '/staff',
        billing: '/staff',
        settings: '/staff/profile',
        updates: '/staff/cards',
        activity: '/staff/activity',
        profile: '/staff/profile',
      };
    case 'practitioner':
      return {
        home: '/practitioner',
        today: '/practitioner',
        appointments: '/practitioner/appointments',
        customers: '/practitioner',
        cards: '/practitioner/cards',
        team: '/practitioner',
        reports: '/practitioner',
        billing: '/practitioner',
        settings: '/practitioner/profile',
        updates: '/practitioner/updates',
        activity: '/practitioner/activity',
        profile: '/practitioner/profile',
      };
  }
}
