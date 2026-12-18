import type { LucideIcon } from 'lucide-react';
import { Building2 } from 'lucide-react';
import { canPlatform, type PlatformRole } from '@counterdesk/contracts/permissions';
import { getMasterWorkspaceLinks } from '../../lib/master-routing';

export interface MasterNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

export interface MasterWorkspaceConfig {
  realmLabel: string;
  roleLabel: string;
  nav: MasterNavItem[];
}

export function getMasterWorkspaceConfig(role: PlatformRole): MasterWorkspaceConfig {
  const links = getMasterWorkspaceLinks(role);
  const roleLabels: Record<PlatformRole, string> = {
    super_admin: 'Super Admin',
    support: 'Support Desk',
    finance: 'Finance Desk',
  };

  const nav: MasterNavItem[] = [
    ...(canPlatform(role, 'tenants.view')
      ? [{ href: links.tenants, label: 'Shops', icon: Building2 }]
      : []),
  ];

  return {
    realmLabel: 'Platform Control',
    roleLabel: roleLabels[role],
    nav,
  };
}
