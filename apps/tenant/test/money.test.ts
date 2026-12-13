import { describe, expect, it } from 'vitest';
import { minorToInput, parseMoneyToMinor } from '../src/lib/format';

describe('money helpers (F-03)', () => {
  it('parses decimal and comma-grouped strings to exact minor units', () => {
    expect(parseMoneyToMinor('499.50', 'INR')).toBe(49950);
    expect(parseMoneyToMinor('0.1', 'INR')).toBe(10);
    expect(parseMoneyToMinor('1,600', 'INR')).toBe(160000);
    expect(parseMoneyToMinor('0', 'INR')).toBe(0);
    expect(parseMoneyToMinor('.50', 'INR')).toBe(50);
  });

  it('rejects negatives, more than 2 decimals, and invalid strings', () => {
    expect(parseMoneyToMinor('-10', 'INR')).toBeNull();
    expect(parseMoneyToMinor('12.345', 'INR')).toBeNull();
    expect(parseMoneyToMinor('abc', 'INR')).toBeNull();
    expect(parseMoneyToMinor('', 'INR')).toBeNull();
    expect(parseMoneyToMinor('10.', 'INR')).toBeNull();
  });

  it('round-trips minorToInput -> parseMoneyToMinor losslessly', () => {
    const samples = [0, 1, 10, 50, 100, 49950, 160000, 999999];
    for (const minor of samples) {
      const text = minorToInput(minor, 'INR');
      expect(parseMoneyToMinor(text, 'INR')).toBe(minor);
    }
    expect(minorToInput(49950, 'INR')).toBe('499.50');
    expect(minorToInput(10, 'INR')).toBe('0.10');
    expect(minorToInput(160000, 'INR')).toBe('1600');
  });
});
