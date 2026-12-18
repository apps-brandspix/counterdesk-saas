import React, { useEffect } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, TENANT_REFRESH_STORAGE_KEY, useAuth } from '../src/lib/auth-context';

function Probe({ onReady }: { onReady: (ctx: ReturnType<typeof useAuth>) => void }) {
  const ctx = useAuth();
  useEffect(() => {
    if (!ctx.loading) {
      onReady(ctx);
    }
  }, [ctx, onReady]);
  return <span data-testid="user">{ctx.me?.user.name ?? 'none'}</span>;
}

describe('Impersonation session isolation (F-18)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('stores impersonation token in sessionStorage only, keeps normal refresh token, and never writes tokens to localStorage', async () => {
    window.sessionStorage.setItem(TENANT_REFRESH_STORAGE_KEY, 'normal-refresh');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/api/v1/auth/refresh')) {
          return new Response(
            JSON.stringify({ access_token: 'normal-access', refresh_token: 'normal-refresh-2' }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        const auth = (init?.headers as Record<string, string> | undefined)?.['Authorization'];
        const name = auth === 'Bearer imp-token' ? 'Impersonated Tenant' : 'Normal User';
        return new Response(
          JSON.stringify({
            user: { id: 'u1', name, email: null, phone_e164: '+919876543210', mfa_enabled: false },
            memberships: [],
            active_tenant: null,
            preset: null,
            plan: null,
            usage: { users: 1, appointments_this_month: 0, open_cards: 0 },
            role: 'owner',
            permissions: {},
            session: { is_read_only: auth === 'Bearer imp-token', impersonated_by: null },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }),
    );

    let ctxRef: ReturnType<typeof useAuth> | null = null;
    render(
      <AuthProvider>
        <Probe
          onReady={(ctx) => {
            ctxRef = ctx;
          }}
        />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('user').textContent).toBe('Normal User');
      expect(ctxRef).not.toBeNull();
    });

    await ctxRef!.startImpersonation('imp-token', '2026-12-13T10:00:00.000Z');

    await waitFor(() => {
      expect(screen.getByTestId('user').textContent).toBe('Impersonated Tenant');
    });
    expect(window.sessionStorage.getItem('counterdesk_impersonation_token')).toBe('imp-token');
    expect(window.sessionStorage.getItem('counterdesk_impersonation_expires')).toBe(
      '2026-12-13T10:00:00.000Z',
    );
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.getItem(TENANT_REFRESH_STORAGE_KEY)).toBe('normal-refresh-2');

    ctxRef!.exitImpersonation();
    expect(window.sessionStorage.getItem('counterdesk_impersonation_token')).toBeNull();
    expect(window.sessionStorage.getItem('counterdesk_impersonation_expires')).toBeNull();
    expect(window.sessionStorage.getItem(TENANT_REFRESH_STORAGE_KEY)).toBe('normal-refresh-2');
    expect(window.localStorage.length).toBe(0);
  });
});
