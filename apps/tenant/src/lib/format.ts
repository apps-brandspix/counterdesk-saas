export { minorToInput, parseMoneyToMinor } from '@counterdesk/contracts/domain';

export function formatMoney(amountMinor: number, currency = 'INR', locale = 'en-IN'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
  }).format(amountMinor / 100);
}

export function formatCount(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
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
          timeZone: params.timeZone ?? 'Asia/Kolkata',
          day: 'numeric',
          month: 'short',
        }).format(dt)}`,
      );
    }
  }
  return parts.join(' · ');
}

export function formatTimeInZone(iso: string, timeZone = 'Asia/Kolkata'): string {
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

export function formatDateInZone(iso: string, timeZone = 'Asia/Kolkata'): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(dt);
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
