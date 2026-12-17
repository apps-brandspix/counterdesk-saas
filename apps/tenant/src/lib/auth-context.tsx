'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ThemeMode } from '@counterdesk/ui-tokens';
import { ApiClientError, apiRequest, getApiBaseUrl, type TenantMeResponse } from './api';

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
  setSessionTokens: (tokens: StoredTokens) => Promise<TenantMeResponse | void>;
  startImpersonation: (token: string, expires?: string | null) => Promise<void>;
  exitImpersonation: () => void;
  refreshMe: () => Promise<void>;
  switchTenant: (tenantId: string) => Promise<TenantMeResponse>;
  logout: () => Promise<void>;
  authedFetch: <T>(
    path: string,
    options?: {
      method?: string;
      body?: unknown;
      idempotencyKey?: string;
      ifMatch?: number;
      signal?: AbortSignal;
    },
  ) => Promise<T>;
}

const STORAGE_KEY = 'counterdesk_tenant_tokens';
const IMPERSONATION_TOKEN_KEY = 'counterdesk_impersonation_token';
const IMPERSONATION_EXPIRES_KEY = 'counterdesk_impersonation_expires';
const THEME_KEY = 'counterdesk_theme';

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [tokens, setTokens] = useState<StoredTokens | null>(null);
  const tokensRef = useRef<StoredTokens | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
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
    tokensRef.current = next;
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
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }
    const currentRefresh = tokensRef.current?.refreshToken;
    if (!currentRefresh) {
      return null;
    }
    const promise = (async () => {
      try {
        const res = await apiRequest<{ access_token: string; refresh_token: string }>(
          '/api/v1/auth/refresh',
          { method: 'POST', body: { refresh_token: currentRefresh } },
        );
        const next = { accessToken: res.access_token, refreshToken: res.refresh_token };
        persistTokens(next);
        return next.accessToken;
      } catch (err: unknown) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
          persistTokens(null);
          setMe(null);
        }
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();
    refreshPromiseRef.current = promise;
    return promise;
  }, [persistTokens]);

  const fetchMe = useCallback(
    async (access: string): Promise<TenantMeResponse> => {
      const profile = await apiRequest<TenantMeResponse>('/api/v1/me', {
        token: access,
        onUnauthorized: refreshAccessToken,
      });
      setMe(profile);
      return profile;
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

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) {
        return;
      }
      if (!e.newValue) {
        tokensRef.current = null;
        setTokens(null);
        setMe(null);
        return;
      }
      try {
        const parsed = JSON.parse(e.newValue) as StoredTokens;
        tokensRef.current = parsed;
        setTokens(parsed);
      } catch {
        // ignore malformed storage value
      }
    };
    window.addEventListener('storage', onStorage);

    const impToken = window.sessionStorage.getItem(IMPERSONATION_TOKEN_KEY);
    if (impToken) {
      const impTokens: StoredTokens = { accessToken: impToken, refreshToken: '' };
      tokensRef.current = impTokens;
      setTokens(impTokens);
      fetchMe(impToken)
        .catch(() => {
          window.sessionStorage.removeItem(IMPERSONATION_TOKEN_KEY);
          window.sessionStorage.removeItem(IMPERSONATION_EXPIRES_KEY);
          tokensRef.current = null;
          setTokens(null);
          setMe(null);
        })
        .finally(() => setLoading(false));
      return () => window.removeEventListener('storage', onStorage);
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      setLoading(false);
      return () => window.removeEventListener('storage', onStorage);
    }
    try {
      const parsed = JSON.parse(raw) as StoredTokens;
      tokensRef.current = parsed;
      setTokens(parsed);
      fetchMe(parsed.accessToken)
        .catch(() => {
          // Keep tokens on transient/network errors; refreshAccessToken clears on 401/403.
        })
        .finally(() => setLoading(false));
    } catch {
      persistTokens(null);
      setLoading(false);
    }
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setSessionTokens = useCallback(
    async (next: StoredTokens): Promise<TenantMeResponse> => {
      persistTokens(next);
      return fetchMe(next.accessToken);
    },
    [fetchMe, persistTokens],
  );

  const startImpersonation = useCallback(
    async (token: string, expires?: string | null) => {
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(IMPERSONATION_TOKEN_KEY, token);
        if (expires) {
          window.sessionStorage.setItem(IMPERSONATION_EXPIRES_KEY, expires);
        } else {
          window.sessionStorage.removeItem(IMPERSONATION_EXPIRES_KEY);
        }
      }
      const impTokens: StoredTokens = { accessToken: token, refreshToken: '' };
      tokensRef.current = impTokens;
      setTokens(impTokens);
      await fetchMe(token);
    },
    [fetchMe],
  );

  const exitImpersonation = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(IMPERSONATION_TOKEN_KEY);
      window.sessionStorage.removeItem(IMPERSONATION_EXPIRES_KEY);
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as StoredTokens;
          tokensRef.current = parsed;
          setTokens(parsed);
          void fetchMe(parsed.accessToken).catch(() => undefined);
          return;
        } catch {
          // ignore malformed stored tokens
        }
      }
    }
    tokensRef.current = null;
    setTokens(null);
    setMe(null);
  }, [fetchMe]);

  const refreshMe = useCallback(async () => {
    const access = tokensRef.current?.accessToken;
    if (!access) {
      return;
    }
    await fetchMe(access);
  }, [fetchMe]);

  const authedFetch = useCallback(
    async <T,>(
      path: string,
      options?: {
        method?: string;
        body?: unknown;
        idempotencyKey?: string;
        ifMatch?: number;
        signal?: AbortSignal;
      },
    ): Promise<T> => {
      return apiRequest<T>(path, {
        ...options,
        token: tokensRef.current?.accessToken ?? null,
        onUnauthorized: refreshAccessToken,
      });
    },
    [refreshAccessToken],
  );

  const switchTenant = useCallback(
    async (tenantId: string): Promise<TenantMeResponse> => {
      const res = await authedFetch<{ access_token: string; refresh_token: string }>(
        '/api/v1/auth/switch-tenant',
        { method: 'POST', body: { tenant_id: tenantId } },
      );
      return setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
    },
    [authedFetch, setSessionTokens],
  );

  const logout = useCallback(async () => {
    const access = tokensRef.current?.accessToken;
    const refreshToken = tokensRef.current?.refreshToken;
    if (access) {
      await apiRequest('/api/v1/auth/logout', {
        method: 'POST',
        token: access,
        body: { refresh_token: refreshToken },
      }).catch(() => undefined);
    }
    persistTokens(null);
    setMe(null);
  }, [persistTokens]);

  useEffect(() => {
    if (typeof window === 'undefined' || !me || !tokens?.accessToken) {
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const connect = async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/v1/events/stream`, {
          headers: { Authorization: `Bearer ${tokens.accessToken}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error('SSE unavailable');
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const eventLine = frame.split('\n').find((l) => l.startsWith('event:'));
            const eventName = eventLine?.slice(6).trim();
            if (eventName && eventName !== 'connected') {
              window.dispatchEvent(new CustomEvent('counterdesk:realtime', { detail: eventName }));
              if (eventName === 'tenant.changed') {
                void refreshMe().catch(() => undefined);
              }
            }
          }
        }
      } catch {
        if (active && !controller.signal.aborted) {
          timer = setTimeout(() => void connect(), 3000);
        }
      }
    };

    const onPageHide = () => controller.abort();
    window.addEventListener('pagehide', onPageHide);
    void connect();
    return () => {
      active = false;
      window.removeEventListener('pagehide', onPageHide);
      if (timer) clearTimeout(timer);
      controller.abort();
    };
  }, [me, tokens?.accessToken, refreshMe]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        accessToken: tokens?.accessToken ?? null,
        me,
        theme,
        setTheme: applyTheme,
        setSessionTokens,
        startImpersonation,
        exitImpersonation,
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
