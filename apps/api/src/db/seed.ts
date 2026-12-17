import argon2 from 'argon2';
import type { Db } from 'mongodb';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { ensureDatabaseIndexes } from './indexes.service.js';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type BusinessTypeDoc,
  type CardEventDoc,
  type CustomerDoc,
  type MembershipDoc,
  type MessageTemplateDoc,
  type NumberSequenceDoc,
  type PlanDoc,
  type PlatformUserDoc,
  type ServiceCardDoc,
  type SubscriptionDoc,
  type TenantDoc,
  type UserDoc,
} from './collections.js';

export const DEV_DEFAULT_PASSWORD = 'CounterDesk#Dev2026!';

export async function seedDevDatabase(db: Db): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('Refusing to run dev seed when NODE_ENV=production');
  }

  await ensureDatabaseIndexes(db);

  const now = new Date();

  const businessTypes: Array<Omit<BusinessTypeDoc, 'created_at' | 'updated_at'>> = [
    {
      _id: uuidv7(),
      key: 'repair',
      name: 'Mobile & Electronics Repair',
      practitioner_label: 'Technician',
      card_label: 'Repair card',
      item_label: 'Device / IMEI',
      issue_label: 'Fault / Issue',
      search_hint: 'Search by card no., customer, device or IMEI',
      card_prefix: 'RC',
      services: ['Screen replacement', 'Battery replacement', 'Charging port', 'Water damage', 'Software'],
      card_statuses: [
        { key: 'new', label: 'Received' },
        { key: 'working', label: 'Diagnosing' },
        { key: 'waiting', label: 'Awaiting parts' },
        { key: 'ready', label: 'Ready for pickup' },
        { key: 'closed', label: 'Delivered' },
      ],
      has_visits: false,
      has_warranty: true,
      default_templates: {
        confirm: 'Hi {name}, your appointment at {shop} on {date} at {time} is confirmed. Call {shop_phone} for changes.',
        reminder: 'Hi {name}, reminder for your visit to {shop} tomorrow at {time}.',
        status: 'Hi {name}, your {card} for {item} is now {status}. Balance due: {balance}.',
        thanks: 'Thank you for visiting {shop}, {name}! Reach us at {shop_phone} anytime.',
      },
    },
    {
      _id: uuidv7(),
      key: 'clinic',
      name: 'Clinic / Healthcare',
      practitioner_label: 'Doctor',
      card_label: 'Patient card',
      item_label: 'Visit reason',
      issue_label: 'Notes',
      search_hint: 'Search by card no., patient name or phone',
      card_prefix: 'PC',
      services: ['Consultation', 'Follow-up', 'Lab review', 'Vaccination'],
      card_statuses: [
        { key: 'new', label: 'Registered' },
        { key: 'working', label: 'In consultation' },
        { key: 'waiting', label: 'Tests pending' },
        { key: 'ready', label: 'Report ready' },
        { key: 'closed', label: 'Completed' },
      ],
      has_visits: true,
      has_warranty: false,
      default_templates: {
        confirm: 'Hi {name}, your appointment with {staff} at {shop} on {date} at {time} is confirmed.',
        reminder: 'Hi {name}, reminder for your appointment at {shop} tomorrow at {time}.',
        status: 'Hi {name}, your {card} status at {shop} is now {status}.',
        thanks: 'Thank you for visiting {shop}, {name}. Contact {shop_phone} for assistance.',
      },
    },
    {
      _id: uuidv7(),
      key: 'parlour',
      name: 'Beauty Parlour & Salon',
      practitioner_label: 'Stylist',
      card_label: 'Service card',
      item_label: 'Package / Service',
      issue_label: 'Preferences',
      search_hint: 'Search by card no., client name or service',
      card_prefix: 'SC',
      services: ['Haircut & styling', 'Facial', 'Bridal package', 'Hair colour', 'Manicure & pedicure'],
      card_statuses: [
        { key: 'new', label: 'Booked' },
        { key: 'working', label: 'In service' },
        { key: 'waiting', label: 'Payment due' },
        { key: 'ready', label: 'Next visit due' },
        { key: 'closed', label: 'Completed' },
      ],
      has_visits: true,
      has_warranty: false,
      default_templates: {
        confirm: 'Hi {name}, your booking with {staff} at {shop} on {date} at {time} is confirmed!',
        reminder: 'Hi {name}, looking forward to seeing you at {shop} tomorrow at {time}.',
        status: 'Hi {name}, your {card} at {shop} is updated to {status}. Balance: {balance}.',
        thanks: 'Thank you for visiting {shop}, {name}! See you again soon.',
      },
    },
    {
      _id: uuidv7(),
      key: 'other',
      name: 'Other Service Business',
      practitioner_label: 'Staff',
      card_label: 'Service card',
      item_label: 'Item',
      issue_label: 'Details',
      search_hint: 'Search by card no., customer or item',
      card_prefix: 'SV',
      services: ['Standard service', 'Inspection', 'Maintenance'],
      card_statuses: [
        { key: 'new', label: 'New' },
        { key: 'working', label: 'In progress' },
        { key: 'waiting', label: 'On hold' },
        { key: 'ready', label: 'Ready' },
        { key: 'closed', label: 'Closed' },
      ],
      has_visits: false,
      has_warranty: true,
      default_templates: {
        confirm: 'Hi {name}, your appointment at {shop} on {date} at {time} is confirmed.',
        reminder: 'Hi {name}, reminder for your appointment at {shop} tomorrow at {time}.',
        status: 'Hi {name}, your {card} for {item} is now {status}. Balance: {balance}.',
        thanks: 'Thank you for choosing {shop}, {name}!',
      },
    },
  ];

  for (const bt of businessTypes) {
    await db.collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES).updateOne(
      { key: bt.key },
      { $setOnInsert: { ...bt, created_at: now, updated_at: now } },
      { upsert: true },
    );
  }

  const plans: Array<Omit<PlanDoc, 'created_at' | 'updated_at'>> = [
    {
      _id: uuidv7(),
      key: 'starter',
      name: 'Starter',
      price_monthly_minor: 49900,
      currency: 'INR',
      trial_days: 14,
      limits: { max_users: 2, max_appointments_per_month: 300, max_open_cards: 200 },
      features: { whatsapp_click_to_chat: true, reports: true },
      is_active: true,
      is_default: true,
    },
    {
      _id: uuidv7(),
      key: 'growth',
      name: 'Growth',
      price_monthly_minor: 99900,
      currency: 'INR',
      trial_days: 14,
      limits: { max_users: 6, max_appointments_per_month: 1500, max_open_cards: 1000 },
      features: { whatsapp_click_to_chat: true, reports: true },
      is_active: true,
      is_default: true,
    },
    {
      _id: uuidv7(),
      key: 'pro',
      name: 'Pro',
      price_monthly_minor: 199900,
      currency: 'INR',
      trial_days: 14,
      limits: { max_users: 20, max_appointments_per_month: null, max_open_cards: null },
      features: { whatsapp_click_to_chat: true, reports: true },
      is_active: true,
      is_default: true,
    },
  ];

  for (const plan of plans) {
    await db.collection<PlanDoc>(COLLECTIONS.PLANS).updateOne(
      { key: plan.key },
      { $setOnInsert: { ...plan, created_at: now, updated_at: now } },
      { upsert: true },
    );
  }

  const passwordHash = await argon2.hash(DEV_DEFAULT_PASSWORD, { type: argon2.argon2id });

  await db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS).updateOne(
    { email: 'admin@counterdesk.local' },
    {
      $setOnInsert: {
        _id: uuidv7(),
        email: 'admin@counterdesk.local',
        name: 'Platform Super Admin',
        role: 'super_admin',
        password_hash: passwordHash,
        totp_secret: null,
        totp_enabled: false,
        failed_attempts: 0,
        locked_until: null,
        is_active: true,
        created_at: now,
        updated_at: now,
      },
    },
    { upsert: true },
  );

  const existingTenant = await db
    .collection<TenantDoc>(COLLECTIONS.TENANTS)
    .findOne({ business_name: 'Sri Mobile Repair', deleted_at: null });

  if (existingTenant) {
    return;
  }

  const growthPlan = await db.collection<PlanDoc>(COLLECTIONS.PLANS).findOne({ key: 'growth' });
  const repairType = await db
    .collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES)
    .findOne({ key: 'repair' });

  if (!growthPlan || !repairType) {
    throw new Error('Seed failed: missing starter plan or repair business type');
  }

  const ownerId = uuidv7();
  const staffId = uuidv7();
  const techId = uuidv7();
  const tenantId = uuidv7();

  await db.collection<UserDoc>(COLLECTIONS.USERS).insertMany([
    {
      _id: ownerId,
      name: 'Ramesh Kumar',
      email: 'owner@srimobile.local',
      phone: '+919876543210',
      password_hash: passwordHash,
      failed_attempts: 0,
      locked_until: null,
      created_at: now,
      updated_at: now,
    },
    {
      _id: staffId,
      name: 'Anita Sharma',
      email: 'staff@srimobile.local',
      phone: '+919876543211',
      password_hash: passwordHash,
      failed_attempts: 0,
      locked_until: null,
      created_at: now,
      updated_at: now,
    },
    {
      _id: techId,
      name: 'Vikram Patel',
      email: 'tech@srimobile.local',
      phone: '+919876543212',
      password_hash: passwordHash,
      failed_attempts: 0,
      locked_until: null,
      created_at: now,
      updated_at: now,
    },
  ]);

  const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  await db.collection<TenantDoc>(COLLECTIONS.TENANTS).insertOne({
    _id: tenantId,
    business_name: 'Sri Mobile Repair',
    business_type_key: 'repair',
    card_prefix: 'RC',
    country_code: '91',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    phone: '+919876543210',
    address: '14 MG Road, Bengaluru',
    whatsapp_app: 'whatsapp_business',
    status: 'active',
    plan_id: growthPlan._id,
    trial_ends_at: trialEndsAt,
    owner_user_id: ownerId,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    version: 1,
  });

  await db.collection<SubscriptionDoc>(COLLECTIONS.SUBSCRIPTIONS).insertOne({
    _id: uuidv7(),
    tenantId,
    plan_id: growthPlan._id,
    status: 'active',
    gateway: 'manual',
    gateway_subscription_id: null,
    current_period_start: now,
    current_period_end: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    grace_ends_at: null,
    cancel_at_period_end: false,
    created_at: now,
    updated_at: now,
  });

  await db.collection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS).insertMany([
    {
      _id: uuidv7(),
      tenantId,
      user_id: ownerId,
      role: 'owner',
      status: 'active',
      notification_prefs: { digest_enabled: true, digest_hour: 18, assigned_only: false },
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
    {
      _id: uuidv7(),
      tenantId,
      user_id: staffId,
      role: 'staff',
      status: 'active',
      notification_prefs: { digest_enabled: true, digest_hour: 18, assigned_only: false },
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
    {
      _id: uuidv7(),
      tenantId,
      user_id: techId,
      role: 'practitioner',
      status: 'active',
      notification_prefs: { digest_enabled: true, digest_hour: 18, assigned_only: true },
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
  ]);

  const templateEntries = Object.entries(repairType.default_templates) as Array<
    [keyof typeof repairType.default_templates, string]
  >;
  await db.collection<MessageTemplateDoc>(COLLECTIONS.MESSAGE_TEMPLATES).insertMany(
    templateEntries.map(([key, body]) => ({
      _id: uuidv7(),
      tenantId,
      key,
      body,
      created_at: now,
      updated_at: now,
      version: 1,
    })),
  );

  const cust1Id = uuidv7();
  const cust2Id = uuidv7();
  await db.collection<CustomerDoc>(COLLECTIONS.CUSTOMERS).insertMany([
    {
      _id: cust1Id,
      tenantId,
      name: 'Priya Nair',
      phone: '+919811112222',
      email: 'priya@example.com',
      notes: 'Prefers WhatsApp updates',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
    {
      _id: cust2Id,
      tenantId,
      name: 'Arjun Mehta',
      phone: '+919833334444',
      email: null,
      notes: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
  ]);

  await db.collection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS).insertMany([
    {
      _id: uuidv7(),
      tenantId,
      customer_id: cust1Id,
      practitioner_id: techId,
      service: 'Screen replacement',
      scheduled_at: now,
      status: 'booked',
      expected_charge_minor: 450000,
      notes: 'iPhone 14 cracked glass',
      reminder_opened_at: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
    {
      _id: uuidv7(),
      tenantId,
      customer_id: cust2Id,
      practitioner_id: techId,
      service: 'Battery replacement',
      scheduled_at: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      status: 'confirmed',
      expected_charge_minor: 180000,
      notes: null,
      reminder_opened_at: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
  ]);

  const card1Id = uuidv7();
  await db.collection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS).insertOne({
    _id: card1Id,
    tenantId,
    customer_id: cust1Id,
    practitioner_id: techId,
    card_number: 'RC-1001',
    item: 'iPhone 14 (IMEI 354829100012345)',
    issue: 'Cracked OLED display',
    status: 'working',
    total_minor: 450000,
    advance_minor: 100000,
    balance_minor: 350000,
    due_date: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
    warranty_days: 90,
    visits_total: null,
    visits_used: null,
    message_opened_at: null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    version: 1,
  });

  await db.collection<CardEventDoc>(COLLECTIONS.CARD_EVENTS).insertOne({
    _id: uuidv7(),
    tenantId,
    card_id: card1Id,
    type: 'created',
    actor_id: ownerId,
    payload: { card_number: 'RC-1001', status: 'working' },
    created_at: now,
  });

  await db.collection<NumberSequenceDoc>(COLLECTIONS.NUMBER_SEQUENCES).insertOne({
    _id: uuidv7(),
    tenantId,
    prefix: 'RC',
    seq: 1,
    created_at: now,
  });
}
