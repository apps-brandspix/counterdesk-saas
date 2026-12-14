import i18n from './i18n';

export { minorToInput, parseMoneyToMinor } from '@counterdesk/contracts/domain';

export function formatMoney(amountMinor: number, currency = 'INR', locale = 'en-IN'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
  }).format(amountMinor / 100);
}

export function formatNumber(value: number, locale = 'en-IN'): string {
  return new Intl.NumberFormat(locale).format(value);
}

const COUNT_KEYS: Record<string, string> = {
  visit: 'counts.visit',
  card: 'counts.card',
  record: 'counts.record',
  'open card': 'counts.open_card',
};

export function formatCount(count: number, singular: string, plural?: string): string {
  const key = COUNT_KEYS[singular];
  if (key) {
    return i18n.t(key, { count });
  }
  const unit = count === 1 ? singular : (plural ?? `${singular}s`);
  return `${formatNumber(count)} ${unit}`;
}

export function formatCustomerMeta(params: {
  visitCount: number;
  cardCount: number;
  lastVisitAt?: string | null;
  timeZone?: string;
}): string {
  const parts = [
    formatCount(params.visitCount, 'visit', 'visits'),
    formatCount(params.cardCount, 'card', 'cards'),
  ];
  if (params.lastVisitAt) {
    const dt = new Date(params.lastVisitAt);
    if (!Number.isNaN(dt.getTime())) {
      parts.push(
        `last ${new Intl.DateTimeFormat('en-IN', {
          timeZone: params.timeZone ?? 'UTC',
          day: 'numeric',
          month: 'short',
        }).format(dt)}`,
      );
    }
  }
  return parts.join(' · ');
}

export function formatTimeInZone(iso: string, timeZone: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(dt);
}

export function formatDateInZone(
  iso: string,
  timeZone: string,
  locale = 'en-IN',
): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export function formatDateTimeInZone(
  iso: string,
  timeZone: string,
  locale = 'en-IN',
): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(dt);
}

function getZonedParts(dt: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(dt);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  }
  return {
    year: Number(map['year']),
    month: Number(map['month']),
    day: Number(map['day']),
    hour: Number(map['hour'] === '24' ? '0' : map['hour']),
    minute: Number(map['minute']),
    second: Number(map['second']),
  };
}

export function dayKeyInZone(isoOrDate: string | Date, timeZone: string): string {
  const dt = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(dt.getTime())) {
    return '';
  }
  const { year, month, day } = getZonedParts(dt, timeZone);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function timeKeyInZone(isoOrDate: string | Date, timeZone: string): string {
  const dt = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(dt.getTime())) {
    return '';
  }
  const { hour, minute } = getZonedParts(dt, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function todayInZone(timeZone: string): string {
  return dayKeyInZone(new Date(), timeZone);
}

export function zonedLocalToIso(dateKey: string, time: string, timeZone: string): string {
  const [yStr = '1970', mStr = '1', dStr = '1'] = dateKey.split('-');
  const [hStr = '0', minStr = '0'] = time.split(':');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Number(hStr);
  const minute = Number(minStr);

  const guessMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const p1 = getZonedParts(new Date(guessMs), timeZone);
  const zonedMs1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second);
  const targetMs1 = guessMs - (zonedMs1 - guessMs);

  const p2 = getZonedParts(new Date(targetMs1), timeZone);
  const zonedMs2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second);
  const finalMs = targetMs1 - (zonedMs2 - guessMs);

  return new Date(finalMs).toISOString();
}

export function addDaysToDayKey(dayKey: string, delta: number): string {
  const [yStr = '1970', mStr = '1', dStr = '1'] = dayKey.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + delta));
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns the Monday (ISO week start) YYYY-MM-DD for a given YYYY-MM-DD dayKey.
 */
export function weekStartDayKey(dayKey: string): string {
  const [yStr = '1970', mStr = '1', dStr = '1'] = dayKey.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDaysToDayKey(dayKey, diffToMonday);
}

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return '?';
  }
  if (words.length === 1) {
    return (words[0] ?? '').slice(0, 2).toUpperCase();
  }
  return `${(words[0] ?? '')[0] ?? ''}${(words[1] ?? '')[0] ?? ''}`.toUpperCase();
}
