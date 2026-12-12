-- 0003_tenant_tables_and_rls.up.sql

CREATE TABLE otp_challenges (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  channel text NOT NULL CHECK (channel IN ('sms', 'email', 'whatsapp')),
  destination_hash text NOT NULL,
  code_hash text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('login', 'signup', 'mfa_reset')),
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_otp_challenges_dest ON otp_challenges (destination_hash, created_at DESC);

-- Tenant-owned tables (every table carries tenant_id + FORCE ROW LEVEL SECURITY)
CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'staff', 'practitioner')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'deactivated')),
  permission_version integer NOT NULL DEFAULT 1,
  invited_by_user_id uuid REFERENCES users(id),
  invite_token_hash text,
  invite_expires_at timestamptz,
  notification_prefs jsonb NOT NULL DEFAULT '{"digest_enabled":true,"digest_hour":18,"notify_assigned":true}'::jsonb,
  deactivated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);

CREATE UNIQUE INDEX uq_memberships_tenant_user
  ON memberships (tenant_id, user_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_memberships_user ON memberships (user_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_memberships_updated_at
  BEFORE UPDATE ON memberships
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE tenant_sessions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  membership_id uuid NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL UNIQUE,
  impersonated_by_platform_user_id uuid REFERENCES platform_users(id),
  impersonation_reason text,
  is_read_only boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_tenant_sessions_lookup ON tenant_sessions (tenant_id, user_id) WHERE revoked_at IS NULL;

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone_e164 text NOT NULL,
  notes text,
  whatsapp_opt_in_at timestamptz,
  whatsapp_opt_in_by_user_id uuid REFERENCES users(id),
  anonymized_at timestamptz,
  is_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);

CREATE UNIQUE INDEX uq_customers_tenant_phone
  ON customers (tenant_id, phone_e164)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_customers_tenant_name ON customers (tenant_id, name) WHERE deleted_at IS NULL;
CREATE INDEX idx_customers_tenant_updated ON customers (tenant_id, updated_at);

CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE appointments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id),
  practitioner_user_id uuid REFERENCES users(id),
  service text NOT NULL,
  starts_at timestamptz NOT NULL,
  price_minor bigint NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'confirmed', 'done', 'cancelled', 'no_show')),
  notes text,
  reminder_opened_at timestamptz,
  is_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);

CREATE INDEX idx_appointments_tenant_starts ON appointments (tenant_id, starts_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_appointments_tenant_practitioner_starts
  ON appointments (tenant_id, practitioner_user_id, starts_at)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_appointments_tenant_updated ON appointments (tenant_id, updated_at);

CREATE TRIGGER trg_appointments_updated_at
  BEFORE UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE service_cards (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  number text NOT NULL,
  customer_id uuid NOT NULL REFERENCES customers(id),
  practitioner_user_id uuid REFERENCES users(id),
  item text NOT NULL,
  issue text,
  amount_minor bigint NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  advance_minor bigint NOT NULL DEFAULT 0 CHECK (advance_minor >= 0),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'working', 'waiting', 'ready', 'closed')),
  opened_on date NOT NULL DEFAULT CURRENT_DATE,
  due_on date,
  closed_at timestamptz,
  visits_total integer CHECK (visits_total IS NULL OR visits_total >= 0),
  visits_used integer NOT NULL DEFAULT 0 CHECK (visits_used >= 0),
  warranty_days integer CHECK (warranty_days IS NULL OR warranty_days >= 0),
  notes text,
  notify_opened_at timestamptz,
  is_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  CHECK (visits_total IS NULL OR visits_used <= visits_total)
);

CREATE UNIQUE INDEX uq_service_cards_tenant_number ON service_cards (tenant_id, number);
CREATE INDEX idx_service_cards_tenant_status ON service_cards (tenant_id, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_service_cards_tenant_due ON service_cards (tenant_id, due_on) WHERE deleted_at IS NULL;
CREATE INDEX idx_service_cards_tenant_practitioner
  ON service_cards (tenant_id, practitioner_user_id)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_service_cards_tenant_updated ON service_cards (tenant_id, updated_at);

CREATE TRIGGER trg_service_cards_updated_at
  BEFORE UPDATE ON service_cards
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Immutable customer payment ledger linked to service cards
CREATE TABLE card_payments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES service_cards(id) ON DELETE CASCADE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  method text NOT NULL DEFAULT 'cash' CHECK (method IN ('cash', 'upi', 'card', 'bank', 'other')),
  reference text,
  note text,
  is_advance boolean NOT NULL DEFAULT false,
  received_by_user_id uuid NOT NULL REFERENCES users(id),
  received_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_card_payments_tenant_card ON card_payments (tenant_id, card_id, received_at DESC);

CREATE TABLE card_events (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES service_cards(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('status_change', 'payment', 'visit', 'note')),
  from_value text,
  to_value text,
  amount_minor bigint,
  payment_id uuid REFERENCES card_payments(id),
  note text,
  by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_card_events_tenant_card ON card_events (tenant_id, card_id, created_at DESC);

CREATE TABLE message_templates (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key IN ('confirm', 'reminder', 'status', 'thanks')),
  body text NOT NULL,
  meta_template_id text,
  approval_status text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);

CREATE UNIQUE INDEX uq_message_templates_tenant_key
  ON message_templates (tenant_id, key)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_message_templates_updated_at
  BEFORE UPDATE ON message_templates
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE message_log (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id),
  ref_type text NOT NULL CHECK (ref_type IN ('appointment', 'service_card')),
  ref_id uuid NOT NULL,
  template_key text NOT NULL,
  body text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('click_to_chat', 'cloud_api')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  by_user_id uuid REFERENCES users(id),
  provider_message_id text,
  delivery_status text NOT NULL DEFAULT 'opened',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_message_log_tenant_created ON message_log (tenant_id, created_at DESC);
CREATE INDEX idx_message_log_tenant_ref ON message_log (tenant_id, ref_type, ref_id);

CREATE TABLE number_sequences (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  next_value integer NOT NULL DEFAULT 1001 CHECK (next_value >= 1),
  PRIMARY KEY (tenant_id, name)
);

CREATE TABLE devices (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v7(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('web', 'android', 'ios')),
  push_token text NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE UNIQUE INDEX uq_devices_tenant_token
  ON devices (tenant_id, push_token)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_devices_updated_at
  BEFORE UPDATE ON devices
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE idempotency_keys (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  key text NOT NULL,
  method text NOT NULL,
  path text NOT NULL,
  request_hash text NOT NULL,
  response_status integer NOT NULL,
  response_body jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);

CREATE INDEX idx_idempotency_expires ON idempotency_keys (expires_at);

-- Grants for counterdesk_app
GRANT SELECT, INSERT, UPDATE, DELETE ON
  memberships,
  tenant_sessions,
  customers,
  appointments,
  service_cards,
  message_templates,
  devices,
  number_sequences,
  idempotency_keys
TO counterdesk_app;

-- Immutable / append-only tenant ledgers
GRANT SELECT, INSERT ON card_payments, card_events, message_log TO counterdesk_app;

-- Enable and FORCE RLS on every tenant-owned table
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'memberships',
    'tenant_sessions',
    'customers',
    'appointments',
    'service_cards',
    'card_payments',
    'card_events',
    'message_templates',
    'message_log',
    'number_sequences',
    'devices',
    'idempotency_keys'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());',
      tbl
    );
  END LOOP;
END
$$;
