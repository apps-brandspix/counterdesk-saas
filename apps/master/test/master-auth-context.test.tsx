import React, { useEffect } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MASTER_REFRESH_STORAGE_KEY,
  MasterAuthProvider,
  useMasterAuth,
} from '../src/lib/master-auth-context';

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
      <span data-testid="accessToken">{ctx.accessToken ?? 'none'}</span>
    </div>
  );
}

describe('MasterAuthProvider (in-memory access token & single-flight refresh)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps access token in memory only, never stores tokens in localStorage, and deduplicates 5 parallel 401 refreshes', async () => {
    window.sessionStorage.setItem(MASTER_REFRESH_STORAGE_KEY, 'refresh-1');

    let refreshCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const auth = (init?.headers as Record<string, string> | undefined)?.['Authorization'];

      if (url.endsWith('/admin/v1/auth/refresh')) {
        refreshCalls += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { refresh_token?: string };
        const nextNum = body.refresh_token === 'refresh-1' ? 2 : 3;
        return new Response(
          JSON.stringify({ access_token: `fresh-${nextNum}`, refresh_token: `refresh-${nextNum}` }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.endsWith('/admin/v1/me')) {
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

      if (url.endsWith('/admin/v1/auth/logout')) {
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
    expect(screen.getByTestId('accessToken').textContent).toBe('fresh-2');
    expect(refreshCalls).toBe(1);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.getItem(MASTER_REFRESH_STORAGE_KEY)).toBe('refresh-2');

    await Promise.all([
      capturedCtx!.authedFetch('/admin/v1/parallel?i=1'),
      capturedCtx!.authedFetch('/admin/v1/parallel?i=2'),
      capturedCtx!.authedFetch('/admin/v1/parallel?i=3'),
      capturedCtx!.authedFetch('/admin/v1/parallel?i=4'),
      capturedCtx!.authedFetch('/admin/v1/parallel?i=5'),
    ]);

    expect(refreshCalls).toBe(2);
    expect(window.sessionStorage.getItem(MASTER_REFRESH_STORAGE_KEY)).toBe('refresh-3');

    await act(async () => {
      await capturedCtx!.logout();
    });
    expect(window.sessionStorage.getItem(MASTER_REFRESH_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('user').textContent).toBe('none');
    expect(screen.getByTestId('accessToken').textContent).toBe('none');
  });
});
