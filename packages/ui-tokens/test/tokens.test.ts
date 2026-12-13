import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESIGN_TOKENS } from '../src/index.js';

describe('ui-tokens', () => {
  it('defines matching CSS custom properties for light and dark themes', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../src/tokens.css'), 'utf8');
    expect(css).toContain('--cd-accent: #0e7a58;');
    expect(css).toContain('--cd-bg: #f2f5f3;');
    expect(css).toContain("[data-theme='dark']");
    expect(css).toContain('--cd-bg: #0d1511;');
    expect(DESIGN_TOKENS.accent).toBe('#0e7a58');
    expect(DESIGN_TOKENS.highlight).toBe('#f38b54');
    expect(DESIGN_TOKENS.radii.lg).toBe('22px');
  });
});
