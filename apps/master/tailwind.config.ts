import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        accent: 'var(--cd-accent)',
        bg: 'var(--cd-bg)',
        surface: 'var(--cd-surface)',
        border: 'var(--cd-border)',
        text: 'var(--cd-text)',
        muted: 'var(--cd-text-muted)',
        sidebar: 'var(--cd-sidebar-bg)',
        'sidebar-fg': 'var(--cd-sidebar-fg)',
        'sidebar-muted': 'var(--cd-sidebar-muted)',
      },
      borderRadius: {
        sm: 'var(--cd-radius-sm)',
        md: 'var(--cd-radius-md)',
        lg: 'var(--cd-radius-lg)',
      },
      fontFamily: {
        sans: ['var(--cd-font-sans)'],
        mono: ['var(--cd-font-mono)'],
      },
    },
  },
  plugins: [],
};

export default config;
