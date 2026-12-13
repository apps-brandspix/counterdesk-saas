import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  BadgePercent,
  Building2,
  CreditCard,
  FileText,
  Layers,
  MessageSquareText,
  Repeat,
  RotateCcw,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCircle,
  Wallet,
} from 'lucide-react';
import type { PlatformRole } from '@counterdesk/contracts/permissions';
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

  switch (role) {
    case 'super_admin':
      return {
        realmLabel: 'Platform Control',
        roleLabel: 'Super Admin',
        nav: [
          { href: links.home, label: 'Platform Overview', icon: Activity, exact: true },
          { href: links.tenants, label: 'Businesses / Tenants', icon: Building2 },
          { href: links.platformUsers, label: 'Platform Users', icon: ShieldCheck },
          { href: links.plans, label: 'Plans & Pricing', icon: Layers },
          { href: links.subscriptions, label: 'Subscriptions', icon: Repeat },
          { href: links.billing, label: 'Billing & Invoices', icon: CreditCard },
          { href: links.refundsCoupons, label: 'Refunds & Coupons', icon: BadgePercent },
          { href: links.presets, label: 'Business Presets', icon: SlidersHorizontal },
          { href: links.settings, label: 'Platform Settings', icon: Settings },
          { href: links.auditLog, label: 'Audit Logs', icon: ScrollText },
        ],
      };

    case 'support':
      return {
        realmLabel: 'Customer Support',
        roleLabel: 'Support Desk',
        nav: [
          { href: links.home, label: 'Support Overview', icon: Activity, exact: true },
          { href: links.tenants, label: 'Businesses', icon: Building2 },
          { href: links.notes, label: 'Support Notes', icon: MessageSquareText },
          { href: links.activity, label: 'Support Activity', icon: ScrollText },
          { href: links.profile, label: 'Profile', icon: UserCircle },
        ],
      };

    case 'finance':
      return {
        realmLabel: 'Financial Operations',
        roleLabel: 'Finance Desk',
        nav: [
          { href: links.home, label: 'Finance Overview', icon: Activity, exact: true },
          { href: links.subscriptions, label: 'Subscriptions', icon: Repeat },
          { href: links.invoices, label: 'Invoices', icon: FileText },
          { href: links.payments, label: 'Payments', icon: Wallet },
          { href: links.refunds, label: 'Refunds', icon: RotateCcw },
          { href: links.coupons, label: 'Coupons', icon: BadgePercent },
          { href: links.activity, label: 'Finance Activity', icon: ScrollText },
          { href: links.profile, label: 'Profile', icon: UserCircle },
        ],
      };
  }
}
