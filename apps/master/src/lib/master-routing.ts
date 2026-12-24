import { canPlatform, type PlatformRole } from '@counterdesk/contracts/permissions';

export type MasterWorkspaceHome = '/overview';

export function getMasterHomeRoute(_role: PlatformRole): MasterWorkspaceHome {
  return '/overview';
}

export interface MasterWorkspaceLinks {
  home: string;
  overview: string;
  tenants: string;
  billing: string;
  platform: string;
  team: string;
}

export function getMasterWorkspaceLinks(_role: PlatformRole): MasterWorkspaceLinks {
  return {
    home: '/overview',
    overview: '/overview',
    tenants: '/tenants',
    billing: '/billing',
    platform: '/platform',
    team: '/team',
  };
}

export function isSafeMasterNextPath(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return null;
  }
  if (trimmed === '/login' || trimmed.startsWith('/login?') || trimmed.startsWith('/login/')) {
    return null;
  }
  return trimmed;
}

export function buildMasterLoginRedirectUrl(currentPathWithSearch?: string | null): string {
  const safe = isSafeMasterNextPath(currentPathWithSearch);
  if (!safe || safe === '/') {
    return '/login';
  }
  return `/login?next=${encodeURIComponent(safe)}`;
}

export function canAccessMasterRoute(role: PlatformRole, pathname: string): boolean {
  if (pathname === '/overview' || pathname.startsWith('/overview/')) {
    return canPlatform(role, 'overview.view');
  }
  if (pathname === '/tenants' || pathname.startsWith('/tenants/')) {
    return canPlatform(role, 'tenants.view');
  }
  if (pathname === '/billing' || pathname.startsWith('/billing/')) {
    return canPlatform(role, 'billing.view') || canPlatform(role, 'plans.view');
  }
  if (pathname === '/platform' || pathname.startsWith('/platform/')) {
    return (
      canPlatform(role, 'presets.view') ||
      canPlatform(role, 'feature_flags.view') ||
      canPlatform(role, 'announcements.view')
    );
  }
  if (pathname === '/team' || pathname.startsWith('/team/')) {
    return canPlatform(role, 'audit_log.view') || canPlatform(role, 'platform_users.view');
  }
  return true;
}
