'use client';

import { useEffect } from 'react';
import Image from 'next/image';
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
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
      <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--cd-border)] bg-[#f7f7f7] p-1.5 shadow-[var(--cd-shadow-card)]">
        <Image
          src="/counterdesk-mark.png"
          alt="Counter Desk"
          width={56}
          height={56}
          priority
          unoptimized
          className="h-full w-full object-contain"
        />
      </div>
      <span>Loading Counter Desk...</span>
    </main>
  );
}
