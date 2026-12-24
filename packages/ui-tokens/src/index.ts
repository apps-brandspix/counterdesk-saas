export type ThemeMode = 'light' | 'dark' | 'system';

export const THEME_PRESET_KEYS = [
  'royal_navy',
  'forest_emerald',
  'sunset_coral',
  'amethyst_plum',
  'slate_graphite',
] as const;

export type ThemePresetKey = (typeof THEME_PRESET_KEYS)[number];

export const DEFAULT_THEME_PRESET: ThemePresetKey = 'royal_navy';

export interface ThemeSwatchPreview {
  bg: string;
  surface: string;
  gradientStart: string;
  gradientEnd: string;
  accent: string;
  highlight: string;
  text: string;
  themeColor: string;
}

export interface ThemePresetDefinition {
  key: ThemePresetKey;
  label: string;
  tagline: string;
  isDefault?: boolean;
  light: ThemeSwatchPreview;
  dark: ThemeSwatchPreview;
}

export const TENANT_THEME_PRESETS: readonly ThemePresetDefinition[] = [
  {
    key: 'royal_navy',
    label: 'Royal Navy',
    tagline: 'Official Service Card gradient & cornflower blue',
    isDefault: true,
    light: {
      bg: '#f4f7fc',
      surface: '#ffffff',
      gradientStart: '#1b3a9a',
      gradientEnd: '#07123d',
      accent: '#0b1b55',
      highlight: '#4f74e8',
      text: '#091338',
      themeColor: '#0b1b55',
    },
    dark: {
      bg: '#090f26',
      surface: '#101a3b',
      gradientStart: '#2347b8',
      gradientEnd: '#07123d',
      accent: '#3359d6',
      highlight: '#8fb0ff',
      text: '#f4f7ff',
      themeColor: '#090f26',
    },
  },
  {
    key: 'forest_emerald',
    label: 'Forest Emerald',
    tagline: 'Classic emerald desk & warm cream canvas',
    light: {
      bg: '#f6f1e9',
      surface: '#fffdf9',
      gradientStart: '#0b4d2e',
      gradientEnd: '#06301d',
      accent: '#0b4d2e',
      highlight: '#ff6a2b',
      text: '#1d1f1e',
      themeColor: '#0b4d2e',
    },
    dark: {
      bg: '#0d1511',
      surface: '#15211b',
      gradientStart: '#187a4e',
      gradientEnd: '#062114',
      accent: '#187a4e',
      highlight: '#b7e8c0',
      text: '#f3efe8',
      themeColor: '#0d1511',
    },
  },
  {
    key: 'sunset_coral',
    label: 'Sunset Coral',
    tagline: 'Warm terracotta & sunlit ivory tones',
    light: {
      bg: '#fcf6f2',
      surface: '#fffdfb',
      gradientStart: '#c63e05',
      gradientEnd: '#5a1903',
      accent: '#b83804',
      highlight: '#ff8c5a',
      text: '#29150e',
      themeColor: '#9a2e04',
    },
    dark: {
      bg: '#180d09',
      surface: '#25140f',
      gradientStart: '#d6480c',
      gradientEnd: '#4f1503',
      accent: '#c2410c',
      highlight: '#ffb48f',
      text: '#fdf4ef',
      themeColor: '#180d09',
    },
  },
  {
    key: 'amethyst_plum',
    label: 'Amethyst Studio',
    tagline: 'Deep studio violet & soft lavender mist',
    light: {
      bg: '#f8f6fc',
      surface: '#ffffff',
      gradientStart: '#6d28d9',
      gradientEnd: '#2e1065',
      accent: '#5b21b6',
      highlight: '#8b5cf6',
      text: '#1f123d',
      themeColor: '#4c1d95',
    },
    dark: {
      bg: '#110b1e',
      surface: '#1b1230',
      gradientStart: '#7c3aed',
      gradientEnd: '#270d57',
      accent: '#6d28d9',
      highlight: '#c4b5fd',
      text: '#f5f2ff',
      themeColor: '#110b1e',
    },
  },
  {
    key: 'slate_graphite',
    label: 'Graphite Slate',
    tagline: 'Crisp monochrome slate & sky steel accents',
    light: {
      bg: '#f7f8fa',
      surface: '#ffffff',
      gradientStart: '#334155',
      gradientEnd: '#0f172a',
      accent: '#1e293b',
      highlight: '#0284c7',
      text: '#0f172a',
      themeColor: '#0f172a',
    },
    dark: {
      bg: '#0b1018',
      surface: '#131c29',
      gradientStart: '#475569',
      gradientEnd: '#0f172a',
      accent: '#3b5373',
      highlight: '#7dd3fc',
      text: '#f1f5f9',
      themeColor: '#0b1018',
    },
  },
] as const;

export function isValidThemePreset(value: unknown): value is ThemePresetKey {
  return (
    typeof value === 'string' &&
    (THEME_PRESET_KEYS as readonly string[]).includes(value)
  );
}

export function getThemePreset(key?: string | null): ThemePresetDefinition {
  return (
    TENANT_THEME_PRESETS.find((preset) => preset.key === key) ?? TENANT_THEME_PRESETS[0]!
  );
}

export const DESIGN_TOKENS = {
  royalNavy: '#0b1b55',
  royalBlue: '#1b3a9a',
  cornflower: '#4f74e8',
  cornflowerSoft: '#8fb0ff',
  forest: '#0b4d2e',
  forestDeep: '#06301d',
  mint: '#b7e8c0',
  cream: '#f6f1e9',
  peach: '#ff9a6b',
  orange: '#ff6a2b',
  orangeCta: '#d44507',
  charcoal: '#1d1f1e',
  burgundy: '#8b1a2e',
  blush: '#f3d9d6',
  accent: '#0b1b55',
  highlight: '#4f74e8',
  light: {
    bg: '#f4f7fc',
    surface: '#ffffff',
    surfaceMuted: '#e9eff9',
    surfaceTinted: '#e8eefc',
    surfaceWarm: '#f0f4fc',
    text: '#091338',
    textMuted: '#4b597a',
    border: '#dce4f4',
  },
  dark: {
    bg: '#090f26',
    surface: '#101a3b',
    surfaceMuted: '#172452',
    surfaceTinted: '#162658',
    surfaceWarm: '#131f47',
    text: '#f4f7ff',
    textMuted: '#a7b8e8',
    border: '#22326b',
  },
  master: {
    bg: '#f4f7fc',
    accent: '#0b1b55',
    blush: '#dce6fd',
    deep: '#07123d',
  },
  radii: {
    sm: '18px',
    md: '24px',
    lg: '32px',
    xl: '40px',
    pill: '9999px',
  },
  touchMinPx: 48,
} as const;
