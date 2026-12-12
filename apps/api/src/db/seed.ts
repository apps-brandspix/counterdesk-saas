import argon2 from 'argon2';
import type { Pool } from 'pg';

export const SEED_IDS = {
  businessTypes: {
    mobileRepair: '01940000-0000-7000-8000-000000000001',
    clinic: '01940000-0000-7000-8000-000000000002',
    parlour: '01940000-0000-7000-8000-000000000003',
    other: '01940000-0000-7000-8000-000000000004',
  },
  plans: {
    starter: '01940000-0001-7000-8000-000000000001',
    growth: '01940000-0001-7000-8000-000000000002',
    pro: '01940000-0001-7000-8000-000000000003',
  },
  superAdminId: '01940000-0002-7000-8000-000000000001',
  tenants: {
    mobileShop: '01940000-0003-7000-8000-000000000001',
    clinic: '01940000-0003-7000-8000-000000000002',
  },
  users: {
    mobileOwner: '01940000-0004-7000-8000-000000000001',
    mobileManager: '01940000-0004-7000-8000-000000000002',
    mobileStaff: '01940000-0004-7000-8000-000000000003',
    mobilePractitioner: '01940000-0004-7000-8000-000000000004',
    clinicOwner: '01940000-0004-7000-8000-000000000005',
    clinicManager: '01940000-0004-7000-8000-000000000006',
    clinicStaff: '01940000-0004-7000-8000-000000000007',
    clinicPractitioner: '01940000-0004-7000-8000-000000000008',
  },
  customers: {
    mobileCustomer: '01940000-0005-7000-8000-000000000001',
    clinicCustomer: '01940000-0005-7000-8000-000000000002',
  },
  appointments: {
    mobileAppointment: '01940000-0006-7000-8000-000000000001',
    clinicAppointment: '01940000-0006-7000-8000-000000000002',
  },
  cards: {
    mobileCard: '01940000-0007-7000-8000-000000000001',
    clinicCard: '01940000-0007-7000-8000-000000000002',
  },
} as const;

const DEFAULT_TEMPLATES = {
  confirm:
    'Hello {name}, your {service} appointment at {shop} is confirmed for {date} at {time}. Reply here if you need to reschedule.',
  reminder:
    'Hi {name}, a reminder from {shop}: your {service} appointment is tomorrow, {date} at {time}.',
  status:
    'Hi {name}, update from {shop}: {item} (card {card}) is now "{status}". Balance due: {balance}. Thank you!',
  thanks:
    'Thank you for visiting {shop}, {name}! Feel free to reach us on {shop_phone} anytime.',
};

export async function seedDatabase(pool: Pool): Promise<void> {
  const devSeedPassword = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';
  const passwordHash = await argon2.hash(devSeedPassword, { type: argon2.argon2id });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Business Type Presets (PDF §3.7 + card_prefix + search_hint)
    const businessTypes = [
      {
        id: SEED_IDS.businessTypes.mobileRepair,
        key: 'mobile_repair',
        label: 'Mobile repair',
        practitioner_label: 'Technician',
        card_label: 'Repair card',
        item_label: 'Device and IMEI',
        issue_label: 'Issue or fault',
        search_hint: 'Search card no., name or device and IMEI',
        card_prefix: 'RC',
        services: ['Screen replacement', 'Battery replacement', 'Charging port repair', 'Water damage check', 'Software / flashing'],
        card_statuses: [
          { key: 'new', label: 'Received' },
          { key: 'working', label: 'Diagnosing' },
          { key: 'waiting', label: 'Awaiting parts' },
          { key: 'ready', label: 'Ready for pickup' },
          { key: 'closed', label: 'Delivered' },
        ],
        has_visits: false,
        has_warranty: true,
        sort_order: 1,
      },
      {
        id: SEED_IDS.businessTypes.clinic,
        key: 'clinic',
        label: 'Hospital or clinic',
        practitioner_label: 'Doctor',
        card_label: 'Patient card',
        item_label: 'Patient file number',
        issue_label: 'Visit note',
        search_hint: 'Search card no., name or patient file no.',
        card_prefix: 'PC',
        services: ['Consultation', 'Follow-up', 'Lab test', 'Dental check-up', 'Vaccination'],
        card_statuses: [
          { key: 'new', label: 'Registered' },
          { key: 'working', label: 'In consultation' },
          { key: 'waiting', label: 'Tests pending' },
          { key: 'ready', label: 'Report ready' },
          { key: 'closed', label: 'Completed' },
        ],
        has_visits: true,
        has_warranty: false,
        sort_order: 2,
      },
      {
        id: SEED_IDS.businessTypes.parlour,
        key: 'parlour',
        label: 'Beauty parlour',
        practitioner_label: 'Stylist',
        card_label: 'Service card',
        item_label: 'Package or membership',
        issue_label: 'Service notes',
        search_hint: 'Search card no., name or package / membership',
        card_prefix: 'SC',
        services: ['Haircut & styling', 'Bridal makeup', 'Facial pack', 'Hair spa', 'Manicure and pedicure'],
        card_statuses: [
          { key: 'new', label: 'Booked' },
          { key: 'working', label: 'In service' },
          { key: 'waiting', label: 'Payment due' },
          { key: 'ready', label: 'Next visit due' },
          { key: 'closed', label: 'Completed' },
        ],
        has_visits: true,
        has_warranty: false,
        sort_order: 3,
      },
      {
        id: SEED_IDS.businessTypes.other,
        key: 'other',
        label: 'Other',
        practitioner_label: 'Staff',
        card_label: 'Service card',
        item_label: 'Item or reference',
        issue_label: 'Notes',
        search_hint: 'Search card no., name or item reference',
        card_prefix: 'SC',
        services: ['Standard service', 'Inspection', 'Follow-up'],
        card_statuses: [
          { key: 'new', label: 'New' },
          { key: 'working', label: 'In progress' },
          { key: 'waiting', label: 'On hold' },
          { key: 'ready', label: 'Ready' },
          { key: 'closed', label: 'Closed' },
        ],
        has_visits: false,
        has_warranty: true,
        sort_order: 4,
      },
    ];

    for (const bt of businessTypes) {
      await client.query(
        `INSERT INTO business_types (
          id, key, label, practitioner_label, card_label, item_label, issue_label,
          search_hint, card_prefix, services, card_statuses, has_visits, has_warranty,
          default_templates, sort_order
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14::jsonb,$15)
        ON CONFLICT (key) DO UPDATE SET
          label = EXCLUDED.label,
          practitioner_label = EXCLUDED.practitioner_label,
          card_label = EXCLUDED.card_label,
          item_label = EXCLUDED.item_label,
          issue_label = EXCLUDED.issue_label,
          search_hint = EXCLUDED.search_hint,
          card_prefix = EXCLUDED.card_prefix,
          services = EXCLUDED.services,
          card_statuses = EXCLUDED.card_statuses,
          has_visits = EXCLUDED.has_visits,
          has_warranty = EXCLUDED.has_warranty,
          default_templates = EXCLUDED.default_templates,
          sort_order = EXCLUDED.sort_order`,
        [
          bt.id,
          bt.key,
          bt.label,
          bt.practitioner_label,
          bt.card_label,
          bt.item_label,
          bt.issue_label,
          bt.search_hint,
          bt.card_prefix,
          JSON.stringify(bt.services),
          JSON.stringify(bt.card_statuses),
          bt.has_visits,
          bt.has_warranty,
          JSON.stringify(DEFAULT_TEMPLATES),
          bt.sort_order,
        ],
      );
    }

    // 2. Subscription Plans (PDF §9 defaults, editable in Master)
    const plans = [
      {
        id: SEED_IDS.plans.starter,
        code: 'starter',
        name: 'Starter',
        price_monthly_minor: 49900,
        price_yearly_minor: 499000,
        limits: { max_users: 2, max_appointments_per_month: 300, max_open_cards: 200 },
        features: { reports_tier: 'basic', reminder_digest: true, whatsapp_cloud_api: false },
      },
      {
        id: SEED_IDS.plans.growth,
        code: 'growth',
        name: 'Growth',
        price_monthly_minor: 99900,
        price_yearly_minor: 999000,
        limits: { max_users: 6, max_appointments_per_month: 1500, max_open_cards: 1000 },
        features: { reports_tier: 'full', reminder_digest: true, whatsapp_cloud_api: true },
      },
      {
        id: SEED_IDS.plans.pro,
        code: 'pro',
        name: 'Pro',
        price_monthly_minor: 199900,
        price_yearly_minor: 1999000,
        limits: { max_users: 20, max_appointments_per_month: null, max_open_cards: null },
        features: { reports_tier: 'full', reminder_digest: true, whatsapp_cloud_api: true },
      },
    ];

    for (const plan of plans) {
      await client.query(
        `INSERT INTO plans (id, code, name, price_monthly_minor, price_yearly_minor, currency, trial_days, limits, features)
         VALUES ($1, $2, $3, $4, $5, 'INR', 14, $6::jsonb, $7::jsonb)
         ON CONFLICT (code) DO UPDATE SET
           name = EXCLUDED.name,
           limits = EXCLUDED.limits,
           features = EXCLUDED.features`,
        [
          plan.id,
          plan.code,
          plan.name,
          plan.price_monthly_minor,
          plan.price_yearly_minor,
          JSON.stringify(plan.limits),
          JSON.stringify(plan.features),
        ],
      );
    }

    // 3. One Platform Super Admin
    await client.query(
      `INSERT INTO platform_users (id, email, name, password_hash, role, mfa_enabled, status)
       VALUES ($1, 'admin@counterdesk.local', 'Platform Super Admin', $2, 'super_admin', false, 'active')
       ON CONFLICT (id) DO NOTHING`,
      [SEED_IDS.superAdminId, passwordHash],
    );

    // 4. Tenant Users (Owner, Manager, Staff, Practitioner per tenant)
    const users = [
      { id: SEED_IDS.users.mobileOwner, email: 'owner@srimobile.local', phone: '+919876543210', name: 'Rajesh S' },
      { id: SEED_IDS.users.mobileManager, email: 'manager@srimobile.local', phone: '+919876543211', name: 'Meena K' },
      { id: SEED_IDS.users.mobileStaff, email: 'staff@srimobile.local', phone: '+919876543212', name: 'Imran A' },
      { id: SEED_IDS.users.mobilePractitioner, email: 'tech@srimobile.local', phone: '+919876543213', name: 'Karthik V' },
      { id: SEED_IDS.users.clinicOwner, email: 'owner@citycare.local', phone: '+919876543220', name: 'Dr. Anand R' },
      { id: SEED_IDS.users.clinicManager, email: 'manager@citycare.local', phone: '+919876543221', name: 'Priya N' },
      { id: SEED_IDS.users.clinicStaff, email: 'staff@citycare.local', phone: '+919876543222', name: 'Suresh M' },
      { id: SEED_IDS.users.clinicPractitioner, email: 'doctor@citycare.local', phone: '+919876543223', name: 'Dr. Anitha P' },
    ];

    for (const u of users) {
      await client.query(
        `INSERT INTO users (id, email, phone_e164, name, password_hash, status)
         VALUES ($1, $2, $3, $4, $5, 'active')
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, u.phone, u.name, passwordHash],
      );
    }

    // 5. Two Test Tenants + Subscriptions + Number Sequences
    const trialEnds = new Date(Date.now() + 14 * 86400 * 1000).toISOString();
    const periodEnd = new Date(Date.now() + 30 * 86400 * 1000).toISOString();

    await client.query(
      `INSERT INTO tenants (id, name, business_type_id, card_prefix, country_code, timezone, currency, status, trial_ends_at, owner_user_id, settings)
       VALUES ($1, 'Sri Mobile Care', $2, 'RC', '91', 'Asia/Kolkata', 'INR', 'trial', $3, $4, '{"phone":"+919876543210","address":"Gandhipuram, Coimbatore","whatsapp_app":"whatsapp"}'::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [SEED_IDS.tenants.mobileShop, SEED_IDS.businessTypes.mobileRepair, trialEnds, SEED_IDS.users.mobileOwner],
    );

    await client.query(
      `INSERT INTO tenants (id, name, business_type_id, card_prefix, country_code, timezone, currency, status, trial_ends_at, owner_user_id, settings)
       VALUES ($1, 'City Care Clinic', $2, 'PC', '91', 'Asia/Kolkata', 'INR', 'active', NULL, $3, '{"phone":"+919876543220","address":"RS Puram, Coimbatore","whatsapp_app":"whatsapp_business"}'::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [SEED_IDS.tenants.clinic, SEED_IDS.businessTypes.clinic, SEED_IDS.users.clinicOwner],
    );

    await client.query(
      `INSERT INTO subscriptions (tenant_id, plan_id, billing_period, status, gateway, current_period_end)
       VALUES
         ($1, $2, 'month', 'trial', 'manual', $3),
         ($4, $5, 'month', 'active', 'razorpay', $6)
       ON CONFLICT (tenant_id) DO NOTHING`,
      [
        SEED_IDS.tenants.mobileShop,
        SEED_IDS.plans.growth,
        trialEnds,
        SEED_IDS.tenants.clinic,
        SEED_IDS.plans.growth,
        periodEnd,
      ],
    );

    await client.query(
      `INSERT INTO number_sequences (tenant_id, name, next_value)
       VALUES ($1, 'service_card', 1002), ($2, 'service_card', 1002)
       ON CONFLICT (tenant_id, name) DO NOTHING`,
      [SEED_IDS.tenants.mobileShop, SEED_IDS.tenants.clinic],
    );

    // 6. Memberships (4 roles per tenant)
    const memberships = [
      { tenantId: SEED_IDS.tenants.mobileShop, userId: SEED_IDS.users.mobileOwner, role: 'owner' },
      { tenantId: SEED_IDS.tenants.mobileShop, userId: SEED_IDS.users.mobileManager, role: 'manager' },
      { tenantId: SEED_IDS.tenants.mobileShop, userId: SEED_IDS.users.mobileStaff, role: 'staff' },
      { tenantId: SEED_IDS.tenants.mobileShop, userId: SEED_IDS.users.mobilePractitioner, role: 'practitioner' },
      { tenantId: SEED_IDS.tenants.clinic, userId: SEED_IDS.users.clinicOwner, role: 'owner' },
      { tenantId: SEED_IDS.tenants.clinic, userId: SEED_IDS.users.clinicManager, role: 'manager' },
      { tenantId: SEED_IDS.tenants.clinic, userId: SEED_IDS.users.clinicStaff, role: 'staff' },
      { tenantId: SEED_IDS.tenants.clinic, userId: SEED_IDS.users.clinicPractitioner, role: 'practitioner' },
    ];

    for (const m of memberships) {
      await client.query(
        `INSERT INTO memberships (tenant_id, user_id, role, status)
         VALUES ($1, $2, $3, 'active')
         ON CONFLICT (tenant_id, user_id) WHERE deleted_at IS NULL DO NOTHING`,
        [m.tenantId, m.userId, m.role],
      );
    }

    // 7. Sample Customers, Appointments, Service Cards, Payments & Events
    await client.query(
      `INSERT INTO customers (id, tenant_id, name, phone_e164, notes, is_sample)
       VALUES
         ($1, $2, 'Arun Kumar', '+919000000001', 'Regular repair customer', true),
         ($3, $4, 'Priya S', '+919000000002', 'Follow-up patient', true)
       ON CONFLICT (id) DO NOTHING`,
      [
        SEED_IDS.customers.mobileCustomer,
        SEED_IDS.tenants.mobileShop,
        SEED_IDS.customers.clinicCustomer,
        SEED_IDS.tenants.clinic,
      ],
    );

    const apptTime = new Date(Date.now() + 3600 * 1000).toISOString();
    await client.query(
      `INSERT INTO appointments (id, tenant_id, customer_id, practitioner_user_id, service, starts_at, price_minor, status, is_sample)
       VALUES
         ($1, $2, $3, $4, 'Screen replacement', $5, 260000, 'booked', true),
         ($6, $7, $8, $9, 'Consultation', $5, 50000, 'confirmed', true)
       ON CONFLICT (id) DO NOTHING`,
      [
        SEED_IDS.appointments.mobileAppointment,
        SEED_IDS.tenants.mobileShop,
        SEED_IDS.customers.mobileCustomer,
        SEED_IDS.users.mobilePractitioner,
        apptTime,
        SEED_IDS.appointments.clinicAppointment,
        SEED_IDS.tenants.clinic,
        SEED_IDS.customers.clinicCustomer,
        SEED_IDS.users.clinicPractitioner,
      ],
    );

    await client.query(
      `INSERT INTO service_cards (id, tenant_id, number, customer_id, practitioner_user_id, item, issue, amount_minor, advance_minor, status, is_sample)
       VALUES
         ($1, $2, 'RC-1001', $3, $4, 'Vivo Y20', 'Touch not working', 260000, 100000, 'working', true),
         ($5, $6, 'PC-1001', $7, $8, 'File 2041', 'Routine follow-up', 150000, 50000, 'new', true)
       ON CONFLICT (id) DO NOTHING`,
      [
        SEED_IDS.cards.mobileCard,
        SEED_IDS.tenants.mobileShop,
        SEED_IDS.customers.mobileCustomer,
        SEED_IDS.users.mobilePractitioner,
        SEED_IDS.cards.clinicCard,
        SEED_IDS.tenants.clinic,
        SEED_IDS.customers.clinicCustomer,
        SEED_IDS.users.clinicPractitioner,
      ],
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
