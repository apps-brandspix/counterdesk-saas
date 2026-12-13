import type { Metadata } from 'next';
import { Bricolage_Grotesque, Inter, JetBrains_Mono } from 'next/font/google';
import { headers } from 'next/headers';
import './globals.css';
import { MasterShellProvider } from '../components/master-shell';
import { MasterAuthProvider } from '../lib/master-auth-context';
import { QueryProvider } from '../lib/query-provider';

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700'],
  display: 'swap',
  variable: '--font-display',
});
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
const mono = JetBrains_Mono({ subsets: ['latin'], display: 'swap', variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'Counter Desk Master',
  description: 'Platform administration dashboard.',
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('counterdesk_master_theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;}else{delete document.documentElement.dataset.theme;}}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${display.variable} ${inter.variable} ${mono.variable}`}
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
