/**
 * Single source of truth for Tenant and Platform RBAC permissions.
 * Used by both NestJS authorization guards and frontend UI navigation/actions.
 */

export const TENANT_ROLES = ['owner', 'manager', 'staff', 'practitioner'] as const;
export type TenantRole = (typeof TENANT_ROLES)[number];

export const PLATFORM_ROLES = ['super_admin', 'support', 'finance'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export type AccessScope = 'none' | 'own' | 'all';

export const TENANT_CAPABILITIES = [
  'billing.view',
  'billing.manage',
  'team.view',
  'team.invite',
  'team.manage_roles',
  'team.deactivate',
  'settings.view',
  'settings.edit',
  'templates.view',
  'templates.edit',
  'appointments.view',
  'appointments.create',
  'appointments.edit',
  'appointments.delete',
  'customers.view',
  'customers.create',
  'customers.edit',
  'customers.delete',
  'cards.view',
  'cards.create',
  'cards.edit',
  'cards.change_status',
  'cards.adjust_visits',
  'cards.record_payment',
  'cards.add_note',
  'cards.refund_discount',
  'cards.delete',
  'messages.open_whatsapp',
  'today.view',
  'reports.view',
  'reports.export_csv',
  'reports.money_totals',
  'data.export',
] as const;

export type TenantCapability = (typeof TENANT_CAPABILITIES)[number];

export const PLATFORM_CAPABILITIES = [
  'overview.view',
  'tenants.view',
  'tenants.edit',
  'tenants.suspend',
  'tenants.reactivate',
  'tenants.extend_trial',
  'tenants.delete',
  'tenants.export',
  'tenants.impersonate_readonly',
  'tenants.reset_user_access',
  'tenants.notes.write',
  'plans.view',
  'plans.manage',
  'billing.view',
  'billing.manage',
  'billing.refund',
  'billing.coupons',
  'billing.webhooks_replay',
  'presets.view',
  'presets.manage',
  'feature_flags.view',
  'feature_flags.manage',
  'announcements.view',
  'announcements.manage',
  'platform_users.view',
  'platform_users.manage',
  'audit_log.view',
] as const;

export type PlatformCapability = (typeof PLATFORM_CAPABILITIES)[number];

/**
 * Tenant permission matrix (single config table).
 * Confirmed scope:
 * - owner: full access within their shop
 * - employee roles (manager, staff, practitioner):
 *   CAN: view Today (own work), view/add customers, create/update appointments & cards,
 *        change statuses, record payments, open/send WhatsApp messages
 *   CANNOT: delete anything, refunds/discounts, reports & money totals, team,
 *           shop settings, templates, plan or billing
 */
const EMPLOYEE_PERMISSIONS: Record<TenantCapability, AccessScope> = {
  'billing.view': 'none',
  'billing.manage': 'none',
  'team.view': 'none',
  'team.invite': 'none',
  'team.manage_roles': 'none',
  'team.deactivate': 'none',
  'settings.view': 'none',
  'settings.edit': 'none',
  'templates.view': 'none',
  'templates.edit': 'none',
  'appointments.view': 'own',
  'appointments.create': 'own',
  'appointments.edit': 'own',
  'appointments.delete': 'none',
  'customers.view': 'all',
  'customers.create': 'all',
  'customers.edit': 'all',
  'customers.delete': 'none',
  'cards.view': 'own',
  'cards.create': 'own',
  'cards.edit': 'own',
  'cards.change_status': 'own',
  'cards.adjust_visits': 'own',
  'cards.record_payment': 'own',
  'cards.add_note': 'own',
  'cards.refund_discount': 'none',
  'cards.delete': 'none',
  'messages.open_whatsapp': 'own',
  'today.view': 'own',
  'reports.view': 'none',
  'reports.export_csv': 'none',
  'reports.money_totals': 'none',
  'data.export': 'none',
};

export const TENANT_PERMISSIONS: Record<TenantRole, Record<TenantCapability, AccessScope>> = {
  owner: {
    'billing.view': 'all',
    'billing.manage': 'all',
    'team.view': 'all',
    'team.invite': 'all',
    'team.manage_roles': 'all',
    'team.deactivate': 'all',
    'settings.view': 'all',
    'settings.edit': 'all',
    'templates.view': 'all',
    'templates.edit': 'all',
    'appointments.view': 'all',
    'appointments.create': 'all',
    'appointments.edit': 'all',
    'appointments.delete': 'all',
    'customers.view': 'all',
    'customers.create': 'all',
    'customers.edit': 'all',
    'customers.delete': 'all',
    'cards.view': 'all',
    'cards.create': 'all',
    'cards.edit': 'all',
    'cards.change_status': 'all',
    'cards.adjust_visits': 'all',
    'cards.record_payment': 'all',
    'cards.add_note': 'all',
    'cards.refund_discount': 'all',
    'cards.delete': 'all',
    'messages.open_whatsapp': 'all',
    'today.view': 'all',
    'reports.view': 'all',
    'reports.export_csv': 'all',
    'reports.money_totals': 'all',
    'data.export': 'all',
  },
  manager: EMPLOYEE_PERMISSIONS,
  staff: EMPLOYEE_PERMISSIONS,
  practitioner: EMPLOYEE_PERMISSIONS,
};

export const PLATFORM_PERMISSIONS: Record<PlatformRole, Record<PlatformCapability, boolean>> = {
  super_admin: {
    'overview.view': true,
    'tenants.view': true,
    'tenants.edit': true,
    'tenants.suspend': true,
    'tenants.reactivate': true,
    'tenants.extend_trial': true,
    'tenants.delete': true,
    'tenants.export': true,
    'tenants.impersonate_readonly': true,
    'tenants.reset_user_access': true,
    'tenants.notes.write': true,
    'plans.view': true,
    'plans.manage': true,
    'billing.view': true,
    'billing.manage': true,
    'billing.refund': true,
    'billing.coupons': true,
    'billing.webhooks_replay': true,
    'presets.view': true,
    'presets.manage': true,
    'feature_flags.view': true,
    'feature_flags.manage': true,
    'announcements.view': true,
    'announcements.manage': true,
    'platform_users.view': true,
    'platform_users.manage': true,
    'audit_log.view': true,
  },
  support: {
    'overview.view': true,
    'tenants.view': true,
    'tenants.edit': false,
    'tenants.suspend': false,
    'tenants.reactivate': false,
    'tenants.extend_trial': false,
    'tenants.delete': false,
    'tenants.export': false,
    'tenants.impersonate_readonly': true,
    'tenants.reset_user_access': true,
    'tenants.notes.write': true,
    'plans.view': true,
    'plans.manage': false,
    'billing.view': true,
    'billing.manage': false,
    'billing.refund': false,
    'billing.coupons': false,
    'billing.webhooks_replay': false,
    'presets.view': true,
    'presets.manage': false,
    'feature_flags.view': true,
    'feature_flags.manage': false,
    'announcements.view': true,
    'announcements.manage': true,
    'platform_users.view': false,
    'platform_users.manage': false,
    'audit_log.view': true,
  },
  finance: {
    'overview.view': true,
    'tenants.view': true,
    'tenants.edit': false,
    'tenants.suspend': false,
    'tenants.reactivate': false,
    'tenants.extend_trial': false,
    'tenants.delete': false,
    'tenants.export': false,
    'tenants.impersonate_readonly': false,
    'tenants.reset_user_access': false,
    'tenants.notes.write': true,
    'plans.view': true,
    'plans.manage': false,
    'billing.view': true,
    'billing.manage': true,
    'billing.refund': true,
    'billing.coupons': true,
    'billing.webhooks_replay': true,
    'presets.view': true,
    'presets.manage': false,
    'feature_flags.view': true,
    'feature_flags.manage': false,
    'announcements.view': true,
    'announcements.manage': false,
    'platform_users.view': false,
    'platform_users.manage': false,
    'audit_log.view': true,
  },
};

export function getTenantScope(role: TenantRole, capability: TenantCapability): AccessScope {
  return TENANT_PERMISSIONS[role][capability];
}

export function canTenant(role: TenantRole, capability: TenantCapability): boolean {
  return getTenantScope(role, capability) !== 'none';
}

export function canPlatform(role: PlatformRole, capability: PlatformCapability): boolean {
  return PLATFORM_PERMISSIONS[role][capability];
}
