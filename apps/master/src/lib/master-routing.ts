import type { PlatformRole } from '@counterdesk/contracts/permissions';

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
