import { describe, expect, it } from 'vitest';
import { escapeCsvCell, toCsv } from '@counterdesk/contracts/domain';

describe('CSV export escaping & formula injection protection (F-17)', () => {
  it('prefixes dangerous leading characters and escapes quotes and commas', () => {
    expect(escapeCsvCell('=HYPERLINK("http://evil.com","click")')).toBe(
      '"\'=HYPERLINK(""http://evil.com"",""click"")"',
    );
    expect(escapeCsvCell('+1234')).toBe('"\'+1234"');
    expect(escapeCsvCell('-1234')).toBe('"\'-1234"');
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');

    const csv = toCsv(
      ['Name', 'Plan'],
      [['Acme, "Mobile" Care', '=1+1']],
    );
    expect(csv).toBe('"Name","Plan"\r\n"Acme, ""Mobile"" Care","\'=1+1"');
  });
});
