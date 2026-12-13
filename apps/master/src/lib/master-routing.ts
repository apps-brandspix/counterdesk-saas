import type { PlatformRole } from '@counterdesk/contracts/permissions';

export type MasterWorkspaceHome = '/super-admin' | '/support' | '/finance';

export function getMasterHomeRoute(role: PlatformRole): MasterWorkspaceHome {
  switch (role) {
    case 'super_admin':
      return '/super-admin';
    case 'support':
      return '/support';
    case 'finance':
      return '/finance';
  }
}

export interface MasterWorkspaceLinks {
  home: MasterWorkspaceHome;
  tenants: string;
  platformUsers: string;
  plans: string;
  subscriptions: string;
  billing: string;
  invoices: string;
  payments: string;
  refunds: string;
  coupons: string;
  refundsCoupons: string;
  presets: string;
  settings: string;
  auditLog: string;
  notes: string;
  activity: string;
  profile: string;
}

export function getMasterWorkspaceLinks(role: PlatformRole): MasterWorkspaceLinks {
  switch (role) {
    case 'super_admin':
      return {
        home: '/super-admin',
        tenants: '/super-admin/tenants',
        platformUsers: '/super-admin/platform-users',
        plans: '/super-admin/plans',
        subscriptions: '/super-admin/subscriptions',
        billing: '/super-admin/billing',
        invoices: '/super-admin/billing',
        payments: '/super-admin/billing',
        refunds: '/super-admin/refunds-coupons',
        coupons: '/super-admin/refunds-coupons',
        refundsCoupons: '/super-admin/refunds-coupons',
        presets: '/super-admin/presets',
        settings: '/super-admin/settings',
        auditLog: '/super-admin/audit-log',
        notes: '/super-admin/tenants',
        activity: '/super-admin/audit-log',
        profile: '/super-admin/settings',
      };
    case 'support':
      return {
        home: '/support',
        tenants: '/support/businesses',
        platformUsers: '/support',
        plans: '/support',
        subscriptions: '/support',
        billing: '/support',
        invoices: '/support',
        payments: '/support',
        refunds: '/support',
        coupons: '/support',
        refundsCoupons: '/support',
        presets: '/support',
        settings: '/support/profile',
        auditLog: '/support/activity',
        notes: '/support/notes',
        activity: '/support/activity',
        profile: '/support/profile',
      };
    case 'finance':
      return {
        home: '/finance',
        tenants: '/finance',
        platformUsers: '/finance',
        plans: '/finance',
        subscriptions: '/finance/subscriptions',
        billing: '/finance/invoices',
        invoices: '/finance/invoices',
        payments: '/finance/payments',
        refunds: '/finance/refunds',
        coupons: '/finance/coupons',
        refundsCoupons: '/finance/refunds',
        presets: '/finance',
        settings: '/finance/profile',
        auditLog: '/finance/activity',
        notes: '/finance',
        activity: '/finance/activity',
        profile: '/finance/profile',
      };
  }
}
