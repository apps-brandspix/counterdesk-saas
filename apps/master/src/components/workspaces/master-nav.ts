import type { LucideIcon } from 'lucide-react';
import {
  Building2,
  CreditCard,
  LayoutDashboard,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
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
    ...(canPlatform(role, 'overview.view')
      ? [{ href: links.overview, label: 'Overview', icon: LayoutDashboard, exact: true }]
      : []),
    ...(canPlatform(role, 'tenants.view')
      ? [{ href: links.tenants, label: 'Shops', icon: Building2 }]
      : []),
    ...(canPlatform(role, 'billing.view') || canPlatform(role, 'plans.view')
      ? [{ href: links.billing, label: 'Billing', icon: CreditCard }]
      : []),
    ...(canPlatform(role, 'presets.view') ||
    canPlatform(role, 'feature_flags.view') ||
    canPlatform(role, 'announcements.view')
      ? [{ href: links.platform, label: 'Platform', icon: SlidersHorizontal }]
      : []),
    ...(canPlatform(role, 'audit_log.view') || canPlatform(role, 'platform_users.view')
      ? [{ href: links.team, label: 'Team & Audit', icon: Shield }]
      : []),
  ];

  return {
    realmLabel: 'Platform Control',
    roleLabel: roleLabels[role],
    nav,
  };
}
