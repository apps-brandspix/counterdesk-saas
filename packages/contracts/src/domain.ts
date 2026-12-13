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

/**
 * Parses a decimal money input string into integer minor units (e.g. paise) without float math.
 * Accepts commas (e.g. "1,600"), up to 2 decimal places. Rejects negatives and >2 decimals.
 */
export function parseMoneyToMinor(text: string, _currency = 'INR'): number | null {
  const cleaned = text.trim().replace(/,/g, '');
  if (!cleaned || !/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(cleaned)) {
    return null;
  }
  const [wholePart = '0', fracPart = ''] = cleaned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const minor = Number(wholePart || '0') * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(minor) || minor < 0) {
    return null;
  }
  return minor;
}

/**
 * Formats integer minor units (e.g. paise) for editable text inputs without float math.
 */
export function minorToInput(minor: number, _currency = 'INR'): string {
  if (!Number.isFinite(minor) || minor < 0) {
    return '0';
  }
  const intMinor = Math.trunc(minor);
  const whole = Math.floor(intMinor / 100);
  const frac = intMinor % 100;
  if (frac === 0) {
    return String(whole);
  }
  return `${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Escapes a single CSV cell: prefixes dangerous leading formula characters (=, +, -, @, tab, CR)
 * with a single quote to prevent spreadsheet formula injection, and doubles internal quotes.
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Serializes headers and rows into RFC 4180 CSV with formula-injection protection.
 */
export function toCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>,
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  return [headerLine, ...bodyLines].join('\r\n');
}
