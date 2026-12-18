import { canPlatform, type PlatformRole } from '@counterdesk/contracts/permissions';

export type MasterWorkspaceHome = '/tenants';

export function getMasterHomeRoute(_role: PlatformRole): MasterWorkspaceHome {
  return '/tenants';
}

export interface MasterWorkspaceLinks {
  home: string;
  tenants: string;
}

export function getMasterWorkspaceLinks(_role: PlatformRole): MasterWorkspaceLinks {
  return {
    home: '/tenants',
    tenants: '/tenants',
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
  if (pathname === '/tenants' || pathname.startsWith('/tenants/')) {
    return canPlatform(role, 'tenants.view');
  }
  return true;
}
