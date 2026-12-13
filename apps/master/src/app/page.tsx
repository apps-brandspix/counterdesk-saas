'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useMasterAuth } from '../lib/master-auth-context';
import { getMasterHomeRoute } from '../lib/master-routing';

export default function MasterRootRedirectPage() {
  const router = useRouter();
  const { loading, me } = useMasterAuth();

  useEffect(() => {
    if (loading) {
      return;
    }
    router.replace(me ? getMasterHomeRoute(me.platform_user.role) : '/login');
  }, [loading, me, router]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
      Loading platform workspace...
    </main>
  );
}
