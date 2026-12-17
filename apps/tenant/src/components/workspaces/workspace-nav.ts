import type { LucideIcon } from 'lucide-react';
import { Calendar, Clock, CreditCard, Settings, Users } from 'lucide-react';
import { canTenant, type TenantRole } from '@counterdesk/contracts/permissions';
import { getWorkspaceLinks } from '../../lib/role-routing';

export interface WorkspaceNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

export interface WorkspaceConfig {
  badge: string;
  subtitle: string;
  desktopNav: WorkspaceNavItem[];
  mobileNav: WorkspaceNavItem[];
}

export function getTenantWorkspaceConfig(
  role: TenantRole,
  presetLabel?: string | null,
  practitionerLabel?: string | null,
): WorkspaceConfig {
  const links = getWorkspaceLinks(role);

  const items: WorkspaceNavItem[] = [
    { href: links.today, label: 'Today', icon: Clock, exact: true },
    { href: links.appointments, label: 'Appointments', icon: Calendar },
    { href: links.cards, label: 'Cards', icon: CreditCard },
    ...(canTenant(role, 'customers.view')
      ? [{ href: links.customers, label: 'Customers', icon: Users }]
      : []),
    ...(canTenant(role, 'settings.view') || canTenant(role, 'team.view')
      ? [{ href: links.settings, label: 'More', icon: Settings }]
      : []),
  ];

  const roleLabels: Record<TenantRole, string> = {
    owner: 'Owner',
    manager: 'Manager',
    staff: 'Staff',
    practitioner: practitionerLabel ?? 'Practitioner',
  };

  return {
    badge: presetLabel ? `${presetLabel} · ${roleLabels[role]}` : `${roleLabels[role]} workspace`,
    subtitle: roleLabels[role],
    desktopNav: items,
    mobileNav: items,
  };
}
