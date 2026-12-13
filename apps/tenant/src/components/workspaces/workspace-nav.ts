import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  BarChart3,
  Calendar,
  ClipboardCheck,
  Clock,
  CreditCard,
  LayoutDashboard,
  Receipt,
  Settings,
  UserCircle,
  Users,
  UsersRound,
} from 'lucide-react';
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

  switch (role) {
    case 'owner': {
      const desktopNav: WorkspaceNavItem[] = [
        { href: links.home, label: 'Overview', icon: LayoutDashboard, exact: true },
        { href: links.today, label: 'Today', icon: Clock },
        { href: links.appointments, label: 'Appointments', icon: Calendar },
        { href: links.customers, label: 'Customers', icon: Users },
        { href: links.cards, label: 'Service Cards', icon: CreditCard },
        { href: links.team, label: 'Team Management', icon: UsersRound },
        { href: links.reports, label: 'Reports', icon: BarChart3 },
        { href: links.billing, label: 'Billing & Subscription', icon: Receipt },
        { href: links.settings, label: 'Business Settings', icon: Settings },
        { href: links.profile, label: 'Profile', icon: UserCircle },
      ];
      return {
        badge: presetLabel ? `${presetLabel} · Owner` : 'Owner workspace',
        subtitle: 'Business Owner',
        desktopNav,
        mobileNav: [
          { href: links.home, label: 'Overview', icon: LayoutDashboard, exact: true },
          { href: links.today, label: 'Today', icon: Clock },
          { href: links.appointments, label: 'Bookings', icon: Calendar },
          { href: links.cards, label: 'Cards', icon: CreditCard },
          { href: links.settings, label: 'Settings', icon: Settings },
        ],
      };
    }

    case 'manager': {
      const desktopNav: WorkspaceNavItem[] = [
        { href: links.home, label: 'Overview', icon: LayoutDashboard, exact: true },
        { href: links.today, label: 'Today', icon: Clock },
        { href: links.appointments, label: 'Appointments', icon: Calendar },
        { href: links.customers, label: 'Customers', icon: Users },
        { href: links.cards, label: 'Service Cards', icon: CreditCard },
        { href: links.team, label: 'Team Management', icon: UsersRound },
        { href: links.reports, label: 'Reports', icon: BarChart3 },
        { href: links.profile, label: 'Profile', icon: UserCircle },
      ];
      return {
        badge: presetLabel ? `${presetLabel} · Manager` : 'Manager workspace',
        subtitle: 'Operations Manager',
        desktopNav,
        mobileNav: [
          { href: links.home, label: 'Overview', icon: LayoutDashboard, exact: true },
          { href: links.today, label: 'Today', icon: Clock },
          { href: links.appointments, label: 'Bookings', icon: Calendar },
          { href: links.cards, label: 'Cards', icon: CreditCard },
          { href: links.team, label: 'Team', icon: UsersRound },
        ],
      };
    }

    case 'staff': {
      const desktopNav: WorkspaceNavItem[] = [
        { href: links.home, label: 'My Dashboard', icon: LayoutDashboard, exact: true },
        { href: links.today, label: 'Today', icon: Clock },
        { href: links.appointments, label: 'Appointments', icon: Calendar },
        ...(canTenant(role, 'customers.view')
          ? [{ href: links.customers, label: 'Customers', icon: Users }]
          : []),
        { href: links.cards, label: 'Service Cards', icon: CreditCard },
        { href: links.activity, label: 'My Activity', icon: Activity },
        { href: links.profile, label: 'Profile', icon: UserCircle },
      ];
      return {
        badge: 'Staff workspace',
        subtitle: 'Front-desk Staff',
        desktopNav,
        mobileNav: [
          { href: links.home, label: 'Home', icon: LayoutDashboard, exact: true },
          { href: links.today, label: 'Today', icon: Clock },
          { href: links.appointments, label: 'Bookings', icon: Calendar },
          { href: links.cards, label: 'Cards', icon: CreditCard },
          { href: links.profile, label: 'Profile', icon: UserCircle },
        ],
      };
    }

    case 'practitioner': {
      const desktopNav: WorkspaceNavItem[] = [
        { href: links.home, label: 'My Dashboard', icon: LayoutDashboard, exact: true },
        { href: links.appointments, label: 'My Appointments', icon: Calendar },
        { href: links.cards, label: 'My Service Cards', icon: CreditCard },
        { href: links.updates, label: 'Work Updates', icon: ClipboardCheck },
        { href: links.activity, label: 'My Activity', icon: Activity },
        { href: links.profile, label: 'Profile', icon: UserCircle },
      ];
      return {
        badge: `${practitionerLabel ?? 'Technician'} workspace`,
        subtitle: practitionerLabel ?? 'Practitioner',
        desktopNav,
        mobileNav: [
          { href: links.home, label: 'Home', icon: LayoutDashboard, exact: true },
          { href: links.appointments, label: 'Appts', icon: Calendar },
          { href: links.cards, label: 'Cards', icon: CreditCard },
          { href: links.updates, label: 'Updates', icon: ClipboardCheck },
          { href: links.profile, label: 'Profile', icon: UserCircle },
        ],
      };
    }
  }
}
