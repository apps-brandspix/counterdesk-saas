import React, { useEffect } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, TENANT_REFRESH_STORAGE_KEY, useAuth } from '../src/lib/auth-context';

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
      <span data-testid="bootError">{ctx.bootError ?? 'none'}</span>
      <span data-testid="accessToken">{ctx.accessToken ?? 'none'}</span>
    </div>
  );
}

describe('AuthProvider (in-memory access token & single-flight refresh)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps access token in memory only, never writes tokens to localStorage, and deduplicates 5 parallel 401 refreshes', async () => {
    window.sessionStorage.setItem(TENANT_REFRESH_STORAGE_KEY, 'refresh-1');

    let meCalls = 0;
    let refreshCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const auth = (init?.headers as Record<string, string> | undefined)?.['Authorization'];

      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshCalls += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { refresh_token?: string };
        const nextNum = body.refresh_token === 'refresh-1' ? 2 : 3;
        return new Response(
          JSON.stringify({ access_token: `fresh-${nextNum}`, refresh_token: `refresh-${nextNum}` }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.endsWith('/api/v1/me')) {
        meCalls += 1;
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

      if (url.endsWith('/api/v1/auth/logout')) {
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
    expect(screen.getByTestId('accessToken').textContent).toBe('fresh-2');
    expect(meCalls).toBe(1);
    expect(refreshCalls).toBe(1);

    // No tokens in localStorage
    expect(window.localStorage.getItem('counterdesk_tenant_tokens')).toBeNull();
    expect(window.localStorage.length).toBe(0);
    // Refresh token rotated in sessionStorage (access token NOT in sessionStorage)
    expect(window.sessionStorage.getItem(TENANT_REFRESH_STORAGE_KEY)).toBe('refresh-2');

    // Fire 5 parallel requests that all 401 -> must trigger only 1 more refresh
    const results = await Promise.all([
      capturedCtx!.authedFetch('/api/v1/parallel?i=1'),
      capturedCtx!.authedFetch('/api/v1/parallel?i=2'),
      capturedCtx!.authedFetch('/api/v1/parallel?i=3'),
      capturedCtx!.authedFetch('/api/v1/parallel?i=4'),
      capturedCtx!.authedFetch('/api/v1/parallel?i=5'),
    ]);

    expect(results).toHaveLength(5);
    expect(refreshCalls).toBe(2);
    expect(window.sessionStorage.getItem(TENANT_REFRESH_STORAGE_KEY)).toBe('refresh-3');

    await act(async () => {
      await capturedCtx!.logout();
    });
    expect(window.sessionStorage.getItem(TENANT_REFRESH_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('user').textContent).toBe('none');
    expect(screen.getByTestId('accessToken').textContent).toBe('none');
  });

  it('clears session when refresh fails with 401 and sets friendly bootError on network error', async () => {
    window.sessionStorage.setItem(TENANT_REFRESH_STORAGE_KEY, 'expired-ref');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { code: 'invalid_refresh_token', message: 'Invalid' } }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });

    expect(window.sessionStorage.getItem(TENANT_REFRESH_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('user').textContent).toBe('none');

    cleanup();
    window.sessionStorage.setItem(TENANT_REFRESH_STORAGE_KEY, 'ref-net');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading').textContent).toBe('false');
    });

    expect(window.localStorage.length).toBe(0);
    expect(screen.getByTestId('bootError').textContent).toContain('Unable to reach the server');
  });
});
