import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_PRESET,
  DESIGN_TOKENS,
  getThemePreset,
  isValidThemePreset,
  TENANT_THEME_PRESETS,
  THEME_PRESET_KEYS,
} from '../src/index.js';

describe('ui-tokens', () => {
  it('defines Royal Navy default and all 5 theme presets for both light and dark modes', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../src/tokens.css'), 'utf8');

    expect(css).toContain('--cd-accent: #0b1b55;');
    expect(css).toContain('--cd-brand-gradient: linear-gradient(135deg, #1b3a9a 0%, #07123d 100%);');
    expect(css).toContain("[data-theme='dark']");
    expect(css).toContain('prefers-reduced-motion');

    for (const presetKey of THEME_PRESET_KEYS) {
      if (presetKey !== DEFAULT_THEME_PRESET) {
        expect(css).toContain(`[data-accent='${presetKey}']`);
        expect(css).toContain(`[data-theme='dark'][data-accent='${presetKey}']`);
        expect(css).toContain(`:root:not([data-theme='light'])[data-accent='${presetKey}']`);
      }
    }

    expect(TENANT_THEME_PRESETS).toHaveLength(5);
    expect(DEFAULT_THEME_PRESET).toBe('royal_navy');
    expect(isValidThemePreset('royal_navy')).toBe(true);
    expect(isValidThemePreset('invalid_theme')).toBe(false);
    expect(getThemePreset('unknown').key).toBe('royal_navy');
    expect(DESIGN_TOKENS.accent).toBe('#0b1b55');
    expect(DESIGN_TOKENS.radii.lg).toBe('32px');
  });
});
