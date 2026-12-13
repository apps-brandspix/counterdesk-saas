import React, { useEffect } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../src/lib/auth-context';

function Probe({ onReady }: { onReady?: (ctx: ReturnType<typeof useAuth>) => void }) {
  const ctx = useAuth();
  useEffect(() => {
    if (!ctx.loading) {
      onReady?.(ctx);
    }
  }, [ctx, onReady]);
  return (
    <div>
      <span data-testid="loading">{String(ctx.loading)}</span>
      <span data-testid="user">{ctx.me?.user.name ?? 'none'}</span>
    </div>
  );
}

describe('AuthProvider (F-02)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('recovers from an expired access token on startup with a single /me bootstrap and single-flight refresh for 5 parallel 401s', async () => {
    window.localStorage.setItem(
      'counterdesk_tenant_tokens',
      JSON.stringify({ accessToken: 'expired-1', refreshToken: 'refresh-1' }),
    );

    let meCalls = 0;
    let refreshCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const auth = (init?.headers as Record<string, string> | undefined)?.['Authorization'];

      if (url.endsWith('/api/v1/me')) {
        meCalls += 1;
        if (auth === 'Bearer expired-1') {
          return new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'expired' } }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            user: { id: 'u1', name: 'Rajesh', email: null, phone_e164: '+919876543210', mfa_enabled: false },
            memberships: [],
            active_tenant: null,
            preset: null,
            plan: null,
            usage: { users: 1, appointments_this_month: 0, open_cards: 0 },
            role: 'owner',
            permissions: {},
            session: { is_read_only: false, impersonated_by: null },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshCalls += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { refresh_token?: string };
        const nextNum = body.refresh_token === 'refresh-1' ? 2 : 3;
        return new Response(
          JSON.stringify({ access_token: `fresh-${nextNum}`, refresh_token: `refresh-${nextNum}` }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.includes('/api/v1/parallel')) {
        if (auth !== 'Bearer fresh-3') {
          return new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'expired' } }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    let capturedCtx: ReturnType<typeof useAuth> | null = null;
    render(
      <AuthProvider>
        <Probe
          onReady={(ctx) => {
            capturedCtx = ctx;
          }}
        />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
      expect(capturedCtx).not.toBeNull();
    });

    expect(screen.getByTestId('user').textContent).toBe('Rajesh');
    // 1 initial 401 + 1 retry after refresh = 2 network calls for a single fetchMe
    expect(meCalls).toBe(2);
    expect(refreshCalls).toBe(1);

    // Now fire 5 parallel requests that all 401 -> must trigger only 1 more refresh
    const results = await Promise.all([
      capturedCtx!.authedFetch('/api/v1/parallel?i=1'),
      capturedCtx!.authedFetch('/api/v1/parallel?i=2'),
      capturedCtx!.authedFetch('/api/v1/parallel?i=3'),
      capturedCtx!.authedFetch('/api/v1/parallel?i=4'),
      capturedCtx!.authedFetch('/api/v1/parallel?i=5'),
    ]);

    expect(results).toHaveLength(5);
    expect(refreshCalls).toBe(2);
  });

  it('keeps stored tokens on startup network error', async () => {
    window.localStorage.setItem(
      'counterdesk_tenant_tokens',
      JSON.stringify({ accessToken: 'acc-1', refreshToken: 'ref-1' }),
    );
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });

    expect(window.localStorage.getItem('counterdesk_tenant_tokens')).not.toBeNull();
  });
});
