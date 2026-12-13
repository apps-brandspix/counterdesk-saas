'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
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
    <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
      Loading Counter Desk...
    </main>
  );
}
