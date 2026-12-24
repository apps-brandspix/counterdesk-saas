import type { Db } from 'mongodb';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { COLLECTIONS, type BusinessTypeDoc, type PlanDoc } from './collections.js';

export const DEFAULT_BUSINESS_TYPES: Array<Omit<BusinessTypeDoc, '_id' | 'created_at' | 'updated_at'>> = [
  {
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

export const DEFAULT_PLANS: Array<Omit<PlanDoc, '_id' | 'created_at' | 'updated_at'>> = [
  {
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

/**
 * Idempotently inserts default business types and plans ($setOnInsert only)
 * so production edits made in Master Console are never overwritten.
 */
export async function ensureDefaultCatalog(db: Db): Promise<void> {
  const now = new Date();
  for (const bt of DEFAULT_BUSINESS_TYPES) {
    await db.collection<BusinessTypeDoc>(COLLECTIONS.BUSINESS_TYPES).updateOne(
      { key: bt.key },
      { $setOnInsert: { _id: uuidv7(), ...bt, created_at: now, updated_at: now } },
      { upsert: true },
    );
  }
  for (const plan of DEFAULT_PLANS) {
    await db.collection<PlanDoc>(COLLECTIONS.PLANS).updateOne(
      { key: plan.key },
      { $setOnInsert: { _id: uuidv7(), ...plan, created_at: now, updated_at: now } },
      { upsert: true },
    );
  }
}
