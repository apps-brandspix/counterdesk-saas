import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESIGN_TOKENS } from '../src/index.js';

describe('ui-tokens', () => {
  it('defines matching CSS custom properties for tenant, master, light and dark themes', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../src/tokens.css'), 'utf8');
    expect(css).toContain('--cd-forest: #0b4d2e;');
    expect(css).toContain('--cd-forest-deep: #06301d;');
    expect(css).toContain('--cd-mint: #b7e8c0;');
    expect(css).toContain('--cd-cream: #f6f1e9;');
    expect(css).toContain('--cd-peach: #ff9a6b;');
    expect(css).toContain('--cd-orange: #ff6a2b;');
    expect(css).toContain('--cd-charcoal: #1d1f1e;');
    expect(css).toContain('--cd-burgundy: #8b1a2e;');
    expect(css).toContain('--cd-blush: #f3d9d6;');
    expect(css).toContain("[data-brand='master']");
    expect(css).toContain("[data-theme='dark']");
    expect(css).toContain('prefers-reduced-motion');
    expect(DESIGN_TOKENS.forest).toBe('#0b4d2e');
    expect(DESIGN_TOKENS.orange).toBe('#ff6a2b');
    expect(DESIGN_TOKENS.burgundy).toBe('#8b1a2e');
    expect(DESIGN_TOKENS.radii.lg).toBe('32px');
  });
});
