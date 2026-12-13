import { describe, expect, it } from 'vitest';
import {
  addDaysToDayKey,
  dayKeyInZone,
  timeKeyInZone,
  zonedLocalToIso,
} from '../src/lib/format';

describe('tenant timezone helpers (F-05)', () => {
  it('converts Asia/Kolkata 10:00 to 04:30Z and round-trips regardless of device TZ', () => {
    const prevTz = process.env['TZ'];
    process.env['TZ'] = 'America/New_York';
    try {
      const utcIso = zonedLocalToIso('2026-12-13', '10:00', 'Asia/Kolkata');
      expect(utcIso).toBe('2026-12-13T04:30:00.000Z');
      expect(dayKeyInZone(utcIso, 'Asia/Kolkata')).toBe('2026-12-13');
      expect(timeKeyInZone(utcIso, 'Asia/Kolkata')).toBe('10:00');
    } finally {
      if (prevTz === undefined) {
        delete process.env['TZ'];
      } else {
        process.env['TZ'] = prevTz;
      }
    }
  });

  it('handles midnight UTC boundary in Asia/Kolkata (+05:30)', () => {
    // 2026-12-13 20:00 UTC is 2026-12-14 01:30 in Asia/Kolkata
    const iso = '2026-12-13T20:00:00.000Z';
    expect(dayKeyInZone(iso, 'Asia/Kolkata')).toBe('2026-12-14');
    expect(timeKeyInZone(iso, 'Asia/Kolkata')).toBe('01:30');
    expect(addDaysToDayKey('2026-12-31', 1)).toBe('2027-01-01');
  });
});
