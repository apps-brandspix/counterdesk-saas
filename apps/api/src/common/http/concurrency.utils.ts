import { BadRequestException, ConflictException } from '@nestjs/common';

export interface CursorToken {
  ts: string;
  id: string;
}

export function parsePageLimit(raw?: string, fallback = 50, max = 100): number {
  if (!raw) {
    return fallback;
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new BadRequestException({
      code: 'validation_failed',
      message: 'limit must be a positive integer',
      fields: { limit: 'invalid' },
    });
  }
  return Math.min(n, max);
}

export function encodeCursor(ts: Date | string, id: string): string {
  const iso = ts instanceof Date ? ts.toISOString() : ts;
  return Buffer.from(JSON.stringify({ ts: iso, id }), 'utf8').toString('base64url');
}

export function decodeCursor(raw?: string): CursorToken | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<CursorToken>;
    if (typeof parsed.ts !== 'string' || typeof parsed.id !== 'string') {
      throw new Error('bad cursor');
    }
    return { ts: parsed.ts, id: parsed.id };
  } catch {
    throw new BadRequestException({
      code: 'validation_failed',
      message: 'Invalid pagination cursor',
      fields: { cursor: 'invalid' },
    });
  }
}

export function parseIfMatchVersion(header?: string): number | undefined {
  if (header === undefined || header.trim() === '') {
    return undefined;
  }
  const cleaned = header.trim().replace(/^W\//i, '').replace(/^"|"$/g, '');
  const version = Number(cleaned);
  if (!Number.isInteger(version) || version < 1) {
    throw new BadRequestException({
      code: 'validation_failed',
      message: 'If-Match header must be a positive integer version',
      fields: { 'If-Match': 'invalid' },
    });
  }
  return version;
}

export function throwVersionConflict(currentRecord: unknown): never {
  throw new ConflictException({
    code: 'version_conflict',
    message: 'Record was updated concurrently',
    current_record: currentRecord,
  });
}
