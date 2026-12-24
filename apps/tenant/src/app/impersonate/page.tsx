'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SurfaceCard, TiltedLabelTag } from '@counterdesk/ui';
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
    <main className="flex min-h-[100dvh] items-center justify-center bg-[image:var(--cd-brand-gradient)] p-6">
      <SurfaceCard className="w-full max-w-md rounded-[32px] p-8 text-center">
        <TiltedLabelTag tone="burgundy">Support Session</TiltedLabelTag>
        <p className="mt-4 font-[family-name:var(--cd-font-display)] text-lg font-bold text-[var(--cd-text)]">
          {error ?? 'Starting read-only support impersonation session...'}
        </p>
      </SurfaceCard>
    </main>
  );
}
