export const COLLECTIONS = {
  // Platform & Global
  BUSINESS_TYPES: 'business_types',
  PLANS: 'plans',
  TENANTS: 'tenants',
  SUBSCRIPTIONS: 'subscriptions',
  INVOICES: 'invoices',
  PLATFORM_USERS: 'platform_users',
  PLATFORM_SETTINGS: 'platform_settings',
  FEATURE_FLAGS: 'feature_flags',
  ANNOUNCEMENTS: 'announcements',
  AUDIT_LOG: 'audit_log',
  WEBHOOK_EVENTS: 'webhook_events',
  USERS: 'users',
  OTP_CHALLENGES: 'otp_challenges',
  REFRESH_TOKENS: 'refresh_tokens',

  // Tenant-scoped (all have tenantId)
  MEMBERSHIPS: 'memberships',
  INVITATIONS: 'invitations',
  CUSTOMERS: 'customers',
  APPOINTMENTS: 'appointments',
  SERVICE_CARDS: 'service_cards',
  CARD_EVENTS: 'card_events',
  MESSAGE_LOG: 'message_log',
  MESSAGE_TEMPLATES: 'message_templates',
  NUMBER_SEQUENCES: 'number_sequences',
  DEVICES: 'devices',
  IDEMPOTENCY_KEYS: 'idempotency_keys',
} as const;

export const TENANT_SCOPED_COLLECTIONS = [
  COLLECTIONS.MEMBERSHIPS,
  COLLECTIONS.INVITATIONS,
  COLLECTIONS.CUSTOMERS,
  COLLECTIONS.APPOINTMENTS,
  COLLECTIONS.SERVICE_CARDS,
  COLLECTIONS.CARD_EVENTS,
  COLLECTIONS.MESSAGE_LOG,
  COLLECTIONS.MESSAGE_TEMPLATES,
  COLLECTIONS.NUMBER_SEQUENCES,
  COLLECTIONS.DEVICES,
  COLLECTIONS.IDEMPOTENCY_KEYS,
] as const;

export type TenantRole = 'owner' | 'manager' | 'staff' | 'practitioner';
export type PlatformRole = 'super_admin' | 'support' | 'finance';
export type TenantStatus = 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled';
export type AppointmentStatus = 'booked' | 'confirmed' | 'done' | 'cancelled' | 'no_show';
export type CardStatusKey = 'new' | 'working' | 'waiting' | 'ready' | 'closed';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank' | 'other';
export type TemplateKey = 'confirm' | 'reminder' | 'status' | 'thanks';
export type ThemePresetKey =
  | 'royal_navy'
  | 'forest_emerald'
  | 'sunset_coral'
  | 'amethyst_plum'
  | 'slate_graphite';

export interface PlatformAppearanceDoc {
  _id: 'appearance';
  theme_key: ThemePresetKey;
  updated_at: Date;
  updated_by?: string | null;
}

export interface PlatformSecurityDoc {
  _id: 'security';
  master_otp_required: boolean;
  updated_at: Date;
  updated_by?: string | null;
}

export interface TenantScopedDoc {
  _id: string;
  tenantId: string;
  created_at: Date;
  updated_at?: Date;
  deleted_at?: Date | null;
  version?: number;
}

export interface BusinessTypeDoc {
  _id: string;
  key: 'repair' | 'clinic' | 'parlour' | 'other';
  name: string;
  practitioner_label: string;
  card_label: string;
  item_label: string;
  issue_label: string;
  search_hint: string;
  card_prefix: string;
  services: string[];
  card_statuses: Array<{ key: CardStatusKey; label: string }>;
  has_visits: boolean;
  has_warranty: boolean;
  default_templates: Record<TemplateKey, string>;
  created_at: Date;
  updated_at: Date;
}

export interface PlanLimits {
  max_users: number | null;
  max_appointments_per_month: number | null;
  max_open_cards: number | null;
}

export interface PlanDoc {
  _id: string;
  key: string;
  name: string;
  price_monthly_minor: number | null;
  currency: string;
  trial_days: number;
  limits: PlanLimits;
  features: Record<string, boolean>;
  is_active: boolean;
  is_default?: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface TenantDoc {
  _id: string;
  business_name: string;
  business_type_key: string;
  card_prefix: string;
  country_code: string;
  timezone: string;
  currency: string;
  phone: string | null;
  address: string | null;
  whatsapp_app: 'whatsapp' | 'whatsapp_business';
  hide_clinic_notes?: boolean;
  theme_key?: ThemePresetKey;
  status: TenantStatus;
  plan_id: string;
  trial_ends_at: Date | null;
  owner_user_id: string;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
  version: number;
}

export interface SubscriptionDoc {
  _id: string;
  tenantId: string;
  plan_id: string;
  status: TenantStatus;
  gateway: 'razorpay' | 'stripe' | 'manual';
  gateway_subscription_id: string | null;
  current_period_start: Date;
  current_period_end: Date | null;
  grace_ends_at: Date | null;
  cancel_at_period_end: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface InvoiceDoc {
  _id: string;
  tenantId: string;
  subscription_id: string;
  invoice_number: string;
  amount_minor: number;
  tax_minor: number;
  total_minor: number;
  currency: string;
  status: 'draft' | 'paid' | 'failed' | 'refunded';
  gateway_payment_id: string | null;
  refunded_minor: number;
  issued_at: Date;
  paid_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface PlatformUserDoc {
  _id: string;
  email: string;
  name: string;
  role: PlatformRole;
  password_hash: string;
  totp_secret: string | null;
  totp_enabled: boolean;
  mfa_required?: boolean;
  mfa_recovery_hashes?: string[];
  failed_attempts: number;
  locked_until: Date | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface UserDoc {
  _id: string;
  name: string;
  email: string | null;
  phone: string | null;
  password_hash: string | null;
  failed_attempts: number;
  locked_until: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface OtpChallengeDoc {
  _id: string;
  channel: 'sms' | 'email' | 'whatsapp';
  destination: string;
  purpose: 'login' | 'signup' | 'password_reset';
  code_hmac: string;
  attempts: number;
  verified_at: Date | null;
  expires_at: Date;
  created_at: Date;
}

export interface RefreshTokenDoc {
  _id: string;
  subject_type: 'tenant' | 'master';
  subject_id: string;
  tenantId: string | null;
  family_id: string;
  token_hash: string;
  revoked_at: Date | null;
  replaced_by_id: string | null;
  expires_at: Date;
  created_at: Date;
}

export interface AuditLogDoc {
  _id: string;
  actor_type: 'platform_user' | 'tenant_user' | 'system' | 'webhook';
  actor_id: string | null;
  tenantId: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  created_at: Date;
}

export interface WebhookEventDoc {
  _id: string;
  provider: 'razorpay' | 'stripe';
  event_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  status: 'processed' | 'failed';
  error_message: string | null;
  processed_at: Date;
  created_at: Date;
}

export interface MembershipDoc extends TenantScopedDoc {
  user_id: string;
  role: TenantRole;
  status: 'active' | 'inactive';
  notification_prefs: {
    digest_enabled: boolean;
    digest_hour: number;
    assigned_only: boolean;
  };
  deleted_at: Date | null;
  version: number;
}

export interface InvitationDoc extends TenantScopedDoc {
  invite_code: string;
  email: string | null;
  phone: string | null;
  role: TenantRole;
  status: 'pending' | 'accepted' | 'revoked';
  invited_by: string;
  expires_at: Date;
  deleted_at: Date | null;
  version: number;
}

export interface CustomerDoc extends TenantScopedDoc {
  name: string;
  phone: string;
  email: string | null;
  notes: string | null;
  is_sample?: boolean;
  updated_at: Date;
  deleted_at: Date | null;
  version: number;
}

export interface AppointmentDoc extends TenantScopedDoc {
  customer_id: string;
  practitioner_id: string | null;
  service: string;
  scheduled_at: Date;
  status: AppointmentStatus;
  expected_charge_minor: number;
  notes: string | null;
  reminder_opened_at: Date | null;
  is_sample?: boolean;
  updated_at: Date;
  deleted_at: Date | null;
  version: number;
}

export interface ServiceCardDoc extends TenantScopedDoc {
  customer_id: string;
  practitioner_id: string | null;
  card_number: string;
  item: string;
  issue: string;
  status: CardStatusKey;
  total_minor: number;
  advance_minor: number;
  balance_minor: number;
  due_date: Date | null;
  warranty_days: number | null;
  visits_total: number | null;
  visits_used: number | null;
  message_opened_at: Date | null;
  is_sample?: boolean;
  updated_at: Date;
  deleted_at: Date | null;
  version: number;
}

export interface CardEventDoc extends TenantScopedDoc {
  card_id: string;
  type: 'created' | 'status_changed' | 'payment_added' | 'visit_used' | 'note_added';
  actor_id: string;
  payload: Record<string, unknown>;
}

export interface MessageLogDoc extends TenantScopedDoc {
  customer_id: string;
  appointment_id: string | null;
  card_id: string | null;
  template_key: TemplateKey | 'custom';
  channel: 'whatsapp';
  destination_masked: string;
  opened_by: string;
}

export interface MessageTemplateDoc extends TenantScopedDoc {
  key: TemplateKey;
  body: string;
  updated_at: Date;
  version: number;
}

export interface NumberSequenceDoc extends TenantScopedDoc {
  prefix: string;
  seq: number;
}

export interface DeviceDoc extends TenantScopedDoc {
  user_id: string;
  platform: 'web' | 'android' | 'ios';
  push_token: string;
  updated_at: Date;
}

export interface IdempotencyKeyDoc extends TenantScopedDoc {
  key: string;
  method: string;
  path: string;
  request_hash: string;
  status_code: number;
  response_body: unknown;
  expires_at: Date;
}
