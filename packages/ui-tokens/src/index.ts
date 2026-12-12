export type ThemeMode = 'light' | 'dark' | 'system';

export const DESIGN_TOKENS = {
  accent: '#0e7a58',
  light: {
    bg: '#f2f5f3',
    surface: '#ffffff',
    surfaceMuted: '#f8faf9',
    text: '#0f1b15',
    textMuted: '#5b6b63',
    border: '#dde5e0',
  },
  dark: {
    bg: '#0d1511',
    surface: '#16211b',
    surfaceMuted: '#1b2821',
    text: '#e7efea',
    textMuted: '#93a59b',
    border: '#24332b',
  },
  radii: {
    sm: '4px',
    md: '6px',
    lg: '8px',
    pill: '9999px',
  },
  touchMinPx: 48,
} as const;
