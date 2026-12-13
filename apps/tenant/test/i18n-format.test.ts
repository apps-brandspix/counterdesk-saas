import { describe, expect, it } from 'vitest';
import { formatCount, formatDateInZone, formatNumber } from '../src/lib/format';
import i18n from '../src/lib/i18n';

describe('i18n plurals, template labels & locale formatters (F-30)', () => {
  it('formats plurals via i18next resource rules', () => {
    expect(formatCount(0, 'card')).toBe('0 cards');
    expect(formatCount(1, 'card')).toBe('1 card');
    expect(formatCount(2, 'visit')).toBe('2 visits');
    expect(i18n.t('templates.confirm')).toBe('Confirm booking');
    expect(i18n.t('templates.thanks')).toBe('Thank you');
  });

  it('formats numbers and dates in tenant locale and zone', () => {
    expect(formatNumber(100000, 'en-IN')).toBe('1,00,000');
    expect(formatDateInZone('2026-12-13T12:00:00.000Z', 'Asia/Kolkata')).toContain('13');
  });
});
