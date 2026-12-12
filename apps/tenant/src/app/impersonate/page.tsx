'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';

export default function ImpersonateLandingPage() {
  const router = useRouter();
  const { setSessionTokens } = useAuth();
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

    if (expires) {
      window.sessionStorage.setItem('counterdesk_impersonation_expires', expires);
    }

    setSessionTokens({ accessToken: token, refreshToken: '' })
      .then(() => router.replace('/today'))
      .catch(() => setError('Impersonation token is invalid or expired.'));
  }, [router, setSessionTokens]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
      {error ?? 'Starting read-only support impersonation session...'}
    </main>
  );
}
