import type { Metadata } from 'next';
import {
  Bricolage_Grotesque,
  Instrument_Serif,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
} from 'next/font/google';
import { headers } from 'next/headers';
import './globals.css';
import { MasterShellProvider } from '../components/master-shell';
import { MasterAuthProvider } from '../lib/master-auth-context';
import { QueryProvider } from '../lib/query-provider';

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  display: 'swap',
  variable: '--font-display',
});
const sans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-sans',
});
const serif = Instrument_Serif({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-serif',
});
const mono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  display: 'swap',
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'ServiceCard Master — by BrandsPix',
  description: 'ServiceCard by BrandsPix platform governance & operations console.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.png', sizes: '64x64', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var root=document.documentElement;var t=localStorage.getItem('counterdesk_master_theme');if(t==='light'||t==='dark'){root.dataset.theme=t;}else{delete root.dataset.theme;}var a=localStorage.getItem('servicecard_master_accent');if(a&&a!=='royal_navy'){root.dataset.accent=a;}else{delete root.dataset.accent;}}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html
      lang="en"
      data-brand="master"
      suppressHydrationWarning
      className={`${display.variable} ${sans.variable} ${serif.variable} ${mono.variable}`}
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <QueryProvider>
          <MasterAuthProvider>
            <MasterShellProvider>{children}</MasterShellProvider>
          </MasterAuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
