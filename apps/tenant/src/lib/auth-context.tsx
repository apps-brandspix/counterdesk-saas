'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ThemeMode } from '@counterdesk/ui-tokens';
import { apiRequest, type TenantMeResponse } from './api';

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

interface AuthContextValue {
  loading: boolean;
  accessToken: string | null;
  me: TenantMeResponse | null;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  setSessionTokens: (tokens: StoredTokens) => Promise<void>;
  refreshMe: () => Promise<void>;
  switchTenant: (tenantId: string) => Promise<void>;
  logout: () => Promise<void>;
  authedFetch: <T>(
    path: string,
    options?: { method?: string; body?: unknown; idempotencyKey?: string; ifMatch?: number },
  ) => Promise<T>;
}

const STORAGE_KEY = 'counterdesk_tenant_tokens';
const THEME_KEY = 'counterdesk_theme';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [tokens, setTokens] = useState<StoredTokens | null>(null);
  const [me, setMe] = useState<TenantMeResponse | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>('system');

  const applyTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_KEY, mode);
      const root = document.documentElement;
      if (mode === 'system') {
        delete root.dataset['theme'];
      } else {
        root.dataset['theme'] = mode;
      }
    }
  }, []);

  const persistTokens = useCallback((next: StoredTokens | null) => {
    setTokens(next);
    if (typeof window !== 'undefined') {
      if (next) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    }
  }, []);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    if (!tokens?.refreshToken) {
      return null;
    }
    try {
      const res = await apiRequest<{ access_token: string; refresh_token: string }>(
        '/api/v1/auth/refresh',
        { method: 'POST', body: { refresh_token: tokens.refreshToken } },
      );
      const next = { accessToken: res.access_token, refreshToken: res.refresh_token };
      persistTokens(next);
      return next.accessToken;
    } catch {
      persistTokens(null);
      setMe(null);
      return null;
    }
  }, [tokens?.refreshToken, persistTokens]);

  const fetchMe = useCallback(
    async (access: string) => {
      const profile = await apiRequest<TenantMeResponse>('/api/v1/me', {
        token: access,
        onUnauthorized: refreshAccessToken,
      });
      setMe(profile);
    },
    [refreshAccessToken],
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const savedTheme = window.localStorage.getItem(THEME_KEY) as ThemeMode | null;
    if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
      applyTheme(savedTheme);
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      setLoading(false);
      return;
    }
    try {
      const parsed = JSON.parse(raw) as StoredTokens;
      setTokens(parsed);
      fetchMe(parsed.accessToken)
        .catch(() => {
          persistTokens(null);
          setMe(null);
        })
        .finally(() => setLoading(false));
    } catch {
      persistTokens(null);
      setLoading(false);
    }
  }, [applyTheme, fetchMe, persistTokens]);

  const setSessionTokens = useCallback(
    async (next: StoredTokens) => {
      persistTokens(next);
      await fetchMe(next.accessToken);
    },
    [fetchMe, persistTokens],
  );

  const refreshMe = useCallback(async () => {
    if (!tokens?.accessToken) {
      return;
    }
    await fetchMe(tokens.accessToken);
  }, [fetchMe, tokens?.accessToken]);

  const authedFetch = useCallback(
    async <T,>(
      path: string,
      options?: { method?: string; body?: unknown; idempotencyKey?: string; ifMatch?: number },
    ): Promise<T> => {
      return apiRequest<T>(path, {
        ...options,
        token: tokens?.accessToken ?? null,
        onUnauthorized: refreshAccessToken,
      });
    },
    [tokens?.accessToken, refreshAccessToken],
  );

  const switchTenant = useCallback(
    async (tenantId: string) => {
      const res = await authedFetch<{ access_token: string; refresh_token: string }>(
        '/api/v1/auth/switch-tenant',
        { method: 'POST', body: { tenant_id: tenantId } },
      );
      await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
    },
    [authedFetch, setSessionTokens],
  );

  const logout = useCallback(async () => {
    if (tokens?.accessToken) {
      await apiRequest('/api/v1/auth/logout', {
        method: 'POST',
        token: tokens.accessToken,
      }).catch(() => undefined);
    }
    persistTokens(null);
    setMe(null);
  }, [tokens?.accessToken, persistTokens]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        accessToken: tokens?.accessToken ?? null,
        me,
        theme,
        setTheme: applyTheme,
        setSessionTokens,
        refreshMe,
        switchTenant,
        logout,
        authedFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
