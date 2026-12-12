-- 0002_platform_tables.up.sql

CREATE TABLE business_types (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  key text NOT NULL UNIQUE,
  label text NOT NULL,
  practitioner_label text NOT NULL,
  card_label text NOT NULL,
  item_label text NOT NULL,
  issue_label text NOT NULL,
  search_hint text NOT NULL,
  card_prefix text NOT NULL,
  services jsonb NOT NULL DEFAULT '[]'::jsonb,
  card_statuses jsonb NOT NULL,
  has_visits boolean NOT NULL DEFAULT false,
  has_warranty boolean NOT NULL DEFAULT false,
  default_templates jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);

CREATE TRIGGER trg_business_types_updated_at
  BEFORE UPDATE ON business_types
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  price_monthly_minor bigint NOT NULL DEFAULT 0 CHECK (price_monthly_minor >= 0),
  price_yearly_minor bigint NOT NULL DEFAULT 0 CHECK (price_yearly_minor >= 0),
  currency text NOT NULL DEFAULT 'INR',
  trial_days integer NOT NULL DEFAULT 14 CHECK (trial_days >= 0),
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);

CREATE TRIGGER trg_plans_updated_at
  BEFORE UPDATE ON plans
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Global identity table (a person can belong to multiple tenants)
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  email text,
  phone_e164 text,
  name text NOT NULL,
  password_hash text,
  totp_secret_enc text,
  mfa_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked', 'disabled')),
  failed_login_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL)
);

CREATE UNIQUE INDEX uq_users_email ON users (lower(email)) WHERE email IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX uq_users_phone ON users (phone_e164) WHERE phone_e164 IS NOT NULL AND deleted_at IS NULL;

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  name text NOT NULL,
  business_type_id uuid NOT NULL REFERENCES business_types(id),
  card_prefix text NOT NULL,
  country_code text NOT NULL DEFAULT '91',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'past_due', 'suspended', 'cancelled')),
  trial_ends_at timestamptz,
  owner_user_id uuid NOT NULL REFERENCES users(id),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  sample_data_loaded boolean NOT NULL DEFAULT false,
  purge_after timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);

CREATE INDEX idx_tenants_status ON tenants (status) WHERE deleted_at IS NULL;
CREATE INDEX idx_tenants_owner ON tenants (owner_user_id);

CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON tenants
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES plans(id),
  scheduled_plan_id uuid REFERENCES plans(id),
  billing_period text NOT NULL DEFAULT 'month' CHECK (billing_period IN ('month', 'year')),
  status text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'past_due', 'suspended', 'cancelled')),
  gateway text NOT NULL DEFAULT 'manual' CHECK (gateway IN ('razorpay', 'stripe', 'manual')),
  gateway_customer_id text,
  gateway_subscription_id text,
  current_period_start timestamptz NOT NULL DEFAULT now(),
  current_period_end timestamptz NOT NULL,
  past_due_since timestamptz,
  retry_count integer NOT NULL DEFAULT 0,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1
);

CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE coupons (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  code text NOT NULL UNIQUE,
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'fixed_minor')),
  discount_value integer NOT NULL CHECK (discount_value > 0),
  currency text,
  max_redemptions integer,
  redemptions_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_coupons_updated_at
  BEFORE UPDATE ON coupons
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  coupon_id uuid NOT NULL REFERENCES coupons(id),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  redeemed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (coupon_id, tenant_id)
);

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  financial_year text NOT NULL,
  number text NOT NULL UNIQUE,
  subtotal_minor bigint NOT NULL CHECK (subtotal_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_rate_bps integer NOT NULL DEFAULT 1800 CHECK (tax_rate_bps >= 0),
  tax_minor bigint NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'paid', 'void', 'refunded')),
  billing_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  gateway text CHECK (gateway IN ('razorpay', 'stripe', 'offline')),
  gateway_invoice_id text,
  issued_at timestamptz,
  paid_at timestamptz,
  pdf_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1
);

CREATE INDEX idx_invoices_tenant_issued ON invoices (tenant_id, issued_at DESC);

CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE platform_users (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  email text NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('super_admin', 'support', 'finance')),
  totp_secret_enc text,
  mfa_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  failed_login_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);

CREATE UNIQUE INDEX uq_platform_users_email ON platform_users (lower(email)) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_platform_users_updated_at
  BEFORE UPDATE ON platform_users
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE platform_sessions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  platform_user_id uuid NOT NULL REFERENCES platform_users(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL UNIQUE,
  mfa_verified boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_platform_sessions_user ON platform_sessions (platform_user_id) WHERE revoked_at IS NULL;

CREATE TABLE subscription_payments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES invoices(id),
  gateway text NOT NULL CHECK (gateway IN ('razorpay', 'stripe', 'offline')),
  gateway_payment_id text,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL CHECK (status IN ('pending', 'captured', 'failed', 'refunded', 'partially_refunded')),
  failure_reason text,
  attempt_number integer NOT NULL DEFAULT 1,
  offline_reference text,
  recorded_by_platform_user_id uuid REFERENCES platform_users(id),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_sub_payments_gateway_id
  ON subscription_payments (gateway, gateway_payment_id)
  WHERE gateway_payment_id IS NOT NULL;
CREATE INDEX idx_sub_payments_tenant ON subscription_payments (tenant_id, created_at DESC);

CREATE TRIGGER trg_subscription_payments_updated_at
  BEFORE UPDATE ON subscription_payments
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE subscription_refunds (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  payment_id uuid NOT NULL REFERENCES subscription_payments(id),
  invoice_id uuid REFERENCES invoices(id),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  gateway_refund_id text,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
  initiated_by_platform_user_id uuid NOT NULL REFERENCES platform_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_subscription_refunds_updated_at
  BEFORE UPDATE ON subscription_refunds
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE webhook_events (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  provider text NOT NULL CHECK (provider IN ('razorpay', 'stripe', 'whatsapp')),
  external_event_id text NOT NULL,
  event_type text NOT NULL,
  signature_valid boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, external_event_id)
);

CREATE INDEX idx_webhook_events_status ON webhook_events (status, created_at DESC);

CREATE TABLE feature_flags (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  key text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('global', 'plan', 'tenant')),
  scope_id uuid,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_feature_flags_scope
  ON feature_flags (key, scope, COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TRIGGER trg_feature_flags_updated_at
  BEFORE UPDATE ON feature_flags
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE tenant_notes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  author_platform_user_id uuid NOT NULL REFERENCES platform_users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_tenant_notes_tenant ON tenant_notes (tenant_id, created_at DESC);

CREATE TABLE announcements (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  title text NOT NULL,
  body text NOT NULL,
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'plan', 'tenant')),
  audience_target_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  created_by_platform_user_id uuid REFERENCES platform_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  actor_type text NOT NULL CHECK (actor_type IN ('platform_user', 'tenant_user', 'system', 'webhook')),
  actor_id uuid,
  tenant_id uuid,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  before_state jsonb,
  after_state jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_tenant_created ON audit_log (tenant_id, created_at DESC);
CREATE INDEX idx_audit_log_actor_created ON audit_log (actor_id, created_at DESC);
CREATE INDEX idx_audit_log_created ON audit_log (created_at DESC);

-- Platform table grants for counterdesk_app (read-only lookup + append-only audit)
GRANT SELECT ON business_types, plans, tenants, subscriptions, feature_flags, announcements, users TO counterdesk_app;
GRANT INSERT ON audit_log TO counterdesk_app;
