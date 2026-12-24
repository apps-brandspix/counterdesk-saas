import argon2 from 'argon2';
import type { Db } from 'mongodb';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { ensureDefaultCatalog } from './default-catalog.js';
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
  await ensureDefaultCatalog(db);

  const now = new Date();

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
