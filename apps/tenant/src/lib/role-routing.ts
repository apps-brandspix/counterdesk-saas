import { canTenant, type TenantRole } from '@counterdesk/contracts/permissions';

export type TenantWorkspaceHome = '/today';

export function isBusinessManagerRole(role: TenantRole): boolean {
  return role === 'owner';
}

export function isEmployeeRole(role: TenantRole): boolean {
  return role === 'manager' || role === 'staff' || role === 'practitioner';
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

export function isSafeNextPath(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return null;
  }
  if (
    trimmed === '/login' ||
    trimmed.startsWith('/login?') ||
    trimmed.startsWith('/login/') ||
    trimmed === '/signin' ||
    trimmed.startsWith('/signin?')
  ) {
    return null;
  }
  return trimmed;
}

export function buildLoginRedirectUrl(currentPathWithSearch?: string | null): string {
  const safe = isSafeNextPath(currentPathWithSearch);
  if (!safe || safe === '/') {
    return '/login';
  }
  return `/login?next=${encodeURIComponent(safe)}`;
}

export function canAccessTenantRoute(role: TenantRole, pathname: string): boolean {
  if (pathname === '/today' || pathname.startsWith('/today/')) {
    return canTenant(role, 'today.view');
  }
  if (pathname === '/bookings' || pathname.startsWith('/bookings/')) {
    return canTenant(role, 'appointments.view');
  }
  if (pathname === '/cards' || pathname.startsWith('/cards/')) {
    return canTenant(role, 'cards.view');
  }
  if (pathname === '/customers' || pathname.startsWith('/customers/')) {
    return canTenant(role, 'customers.view');
  }
  if (pathname === '/shop' || pathname.startsWith('/shop/')) {
    return canTenant(role, 'settings.view') || canTenant(role, 'team.view');
  }
  return true;
}
