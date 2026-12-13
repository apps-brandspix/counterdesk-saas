'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SurfaceCard } from '@counterdesk/ui';
import { useAuth } from '../../lib/auth-context';

export default function ImpersonateLandingPage() {
  const router = useRouter();
  const { startImpersonation } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const hash = window.location.hash.replace(/^#/, '');
    const params = new URLSearchParams(hash);
    const token = params.get('token');
    const expires = params.get('expires');

    // Clear token from URL hash immediately
    window.history.replaceState(null, '', '/app/impersonate');

    if (!token) {
      setError('Missing impersonation token.');
      return;
    }

    startImpersonation(token, expires)
      .then(() => router.replace('/'))
      .catch(() => setError('Impersonation token is invalid or expired.'));
  }, [router, startImpersonation]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center p-6">
      <SurfaceCard className="w-full max-w-md p-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--cd-text-muted)]">
          Support Session
        </p>
        <p className="mt-2 text-sm font-medium text-[var(--cd-text)]">
          {error ?? 'Starting read-only support impersonation session...'}
        </p>
      </SurfaceCard>
    </main>
  );
}
