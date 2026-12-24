'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ServiceCardLogo } from '@counterdesk/ui';
import { useAuth } from '../lib/auth-context';
import { getHomeRouteForRole } from '../lib/role-routing';

export default function RootRedirectPage() {
  const router = useRouter();
  const { loading, me } = useAuth();

  useEffect(() => {
    if (loading) {
      return;
    }
    router.replace(me ? getHomeRouteForRole(me.role) : '/login');
  }, [loading, me, router]);

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
      <ServiceCardLogo layout="stacked" tone="auto" size="lg" align="center" />
      <span>Loading Service Card...</span>
    </main>
  );
}
