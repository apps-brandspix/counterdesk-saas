import React, { useEffect } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MasterAuthProvider, useMasterAuth } from '../src/lib/master-auth-context';

function Probe({ onReady }: { onReady?: (ctx: ReturnType<typeof useMasterAuth>) => void }) {
  const ctx = useMasterAuth();
  useEffect(() => {
    if (!ctx.loading) {
      onReady?.(ctx);
    }
  }, [ctx, onReady]);
  return (
    <div>
      <span data-testid="loading">{String(ctx.loading)}</span>
      <span data-testid="user">{ctx.me?.platform_user.name ?? 'none'}</span>
    </div>
  );
}

describe('MasterAuthProvider (F-02)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('recovers from an expired access token and deduplicates 5 parallel 401 refreshes', async () => {
    window.localStorage.setItem(
      'counterdesk_master_tokens',
      JSON.stringify({ accessToken: 'expired-1', refreshToken: 'refresh-1' }),
    );

    let refreshCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const auth = (init?.headers as Record<string, string> | undefined)?.['Authorization'];

      if (url.endsWith('/admin/v1/me')) {
        if (auth === 'Bearer expired-1') {
          return new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'expired' } }), {
            status: 401,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            platform_user: {
              id: 'p1',
              email: 'admin@counterdesk.in',
              name: 'Super Admin',
              role: 'super_admin',
              mfa_enabled: true,
              last_login_at: null,
            },
            permissions: {},
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.endsWith('/admin/v1/auth/refresh')) {
        refreshCalls += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { refresh_token?: string };
        const nextNum = body.refresh_token === 'refresh-1' ? 2 : 3;
        return new Response(
          JSON.stringify({ access_token: `fresh-${nextNum}`, refresh_token: `refresh-${nextNum}` }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.includes('/admin/v1/parallel')) {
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

    let capturedCtx: ReturnType<typeof useMasterAuth> | null = null;
    render(
      <MasterAuthProvider>
        <Probe
          onReady={(ctx) => {
            capturedCtx = ctx;
          }}
        />
      </MasterAuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('user').textContent).toBe('Super Admin');
    expect(refreshCalls).toBe(1);

    await Promise.all([
      capturedCtx!.authedFetch('/admin/v1/parallel?i=1'),
      capturedCtx!.authedFetch('/admin/v1/parallel?i=2'),
      capturedCtx!.authedFetch('/admin/v1/parallel?i=3'),
      capturedCtx!.authedFetch('/admin/v1/parallel?i=4'),
      capturedCtx!.authedFetch('/admin/v1/parallel?i=5'),
    ]);

    expect(refreshCalls).toBe(2);
  });
});
