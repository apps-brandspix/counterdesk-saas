export type ThemeMode = 'light' | 'dark' | 'system';

export const DESIGN_TOKENS = {
  accent: '#0e7a58',
  highlight: '#ff8b56',
  light: {
    bg: '#f2f5f3',
    surface: '#ffffff',
    surfaceMuted: '#f4f1ea',
    surfaceTinted: '#e4f3ed',
    surfaceWarm: '#f8f4ec',
    text: '#0f1b15',
    textMuted: '#5b6b63',
    border: '#dde5e0',
  },
  dark: {
    bg: '#0d1511',
    surface: '#16221c',
    surfaceMuted: '#1c2b23',
    surfaceTinted: '#132a20',
    surfaceWarm: '#1a241e',
    text: '#e7efea',
    textMuted: '#93a59b',
    border: '#24332b',
  },
  radii: {
    sm: '14px',
    md: '18px',
    lg: '24px',
    pill: '9999px',
  },
  touchMinPx: 48,
} as const;
