import { describe, expect, it } from 'vitest';
import {
  buildWaMeLink,
  computeCardBalance,
  isCardOverdue,
  normalizeDigitsForWaMe,
  renderMessageTemplate,
} from '../src/domain.js';

describe('shared domain helpers', () => {
  it('computes non-negative card balance', () => {
    expect(computeCardBalance(260000, 100000)).toBe(160000);
    expect(computeCardBalance(100000, 150000)).toBe(0);
  });

  it('detects overdue cards only before ready/closed', () => {
    const today = new Date('2026-12-12T10:00:00Z');
    expect(isCardOverdue('2026-12-10', 'working', today)).toBe(true);
    expect(isCardOverdue('2026-12-10', 'ready', today)).toBe(false);
    expect(isCardOverdue('2026-12-10', 'closed', today)).toBe(false);
    expect(isCardOverdue('2026-12-15', 'working', today)).toBe(false);
  });

  it('normalizes phone digits and builds wa.me links', () => {
    expect(normalizeDigitsForWaMe('98765 43210')).toBe('919876543210');
    expect(normalizeDigitsForWaMe('0091-9876543210')).toBe('919876543210');
    expect(buildWaMeLink('+919876543210', 'Hi Arun!')).toBe(
      'https://wa.me/919876543210?text=Hi%20Arun!',
    );
  });

  it('renders WhatsApp templates with all approved placeholders', () => {
    const rendered = renderMessageTemplate(
      'Hi {name}, {item} ({card}) is {status}. Balance {balance}.',
      { name: 'Priya', item: 'Vivo Y20', card: 'RC-1004', status: 'Ready for pickup', balance: '₹1,600' },
    );
    expect(rendered).toBe('Hi Priya, Vivo Y20 (RC-1004) is Ready for pickup. Balance ₹1,600.');
  });
});
