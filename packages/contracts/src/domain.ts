/**
 * Shared pure domain helpers identical between server and frontend clients.
 */

export type CardStatusKey = 'new' | 'working' | 'waiting' | 'ready' | 'closed';

export const CARD_STATUS_KEYS: readonly CardStatusKey[] = [
  'new',
  'working',
  'waiting',
  'ready',
  'closed',
] as const;

export function computeCardBalance(amountMinor: number, advanceMinor: number): number {
  return Math.max(0, amountMinor - advanceMinor);
}

export function isCardOverdue(
  dueOn: string | Date | null | undefined,
  status: CardStatusKey | string,
  referenceDate: Date = new Date(),
): boolean {
  if (!dueOn || status === 'ready' || status === 'closed') {
    return false;
  }
  const dueStr = typeof dueOn === 'string' ? dueOn.slice(0, 10) : dueOn.toISOString().slice(0, 10);
  const todayStr = referenceDate.toISOString().slice(0, 10);
  return dueStr < todayStr;
}

/**
 * Normalizes a phone number to digits-only for wa.me click-to-chat links.
 * Strips non-digits, drops leading 00, and prepends country code to 10-digit numbers.
 */
export function normalizeDigitsForWaMe(phone: string, countryCode = '91'): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length === 10) {
    digits = `${countryCode}${digits}`;
  }
  return digits;
}

export function buildWaMeLink(phone: string, text: string, countryCode = '91'): string {
  const digits = normalizeDigitsForWaMe(phone, countryCode);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export const TEMPLATE_PLACEHOLDERS = [
  'name',
  'shop',
  'shop_phone',
  'service',
  'date',
  'time',
  'staff',
  'card',
  'item',
  'status',
  'amount',
  'balance',
  'due',
] as const;

export type TemplatePlaceholder = (typeof TEMPLATE_PLACEHOLDERS)[number];

export type TemplateVariables = Partial<Record<TemplatePlaceholder, string | number | null | undefined>>;

export function renderMessageTemplate(template: string, vars: TemplateVariables): string {
  return template.replace(/\{([a-z_]+)\}/g, (_match, key: string) => {
    const val = vars[key as TemplatePlaceholder];
    return val === null || val === undefined ? '' : String(val);
  });
}

export function formatMinorCurrency(
  amountMinor: number,
  currency = 'INR',
  locale = 'en-IN',
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
  }).format(amountMinor / 100);
}
