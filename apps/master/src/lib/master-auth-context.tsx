'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ThemeMode } from '@counterdesk/ui-tokens';
import { MasterApiError, masterRequest, type MasterMeResponse } from './admin-api';

interface StoredMasterTokens {
  accessToken: string;
  refreshToken: string;
}

interface MasterAuthContextValue {
  loading: boolean;
  me: MasterMeResponse | null;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  setSessionTokens: (tokens: StoredMasterTokens) => Promise<void>;
  logout: () => Promise<void>;
  authedFetch: <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;
}

const STORAGE_KEY = 'counterdesk_master_tokens';
const THEME_KEY = 'counterdesk_master_theme';

const MasterAuthContext = createContext<MasterAuthContextValue | null>(null);

export function MasterAuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [tokens, setTokens] = useState<StoredMasterTokens | null>(null);
  const tokensRef = useRef<StoredMasterTokens | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const [me, setMe] = useState<MasterMeResponse | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>('light');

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

  const persistTokens = useCallback((next: StoredMasterTokens | null) => {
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
        const res = await masterRequest<{ access_token: string; refresh_token: string }>(
          '/admin/v1/auth/refresh',
          { method: 'POST', body: { refresh_token: currentRefresh } },
        );
        const next = { accessToken: res.access_token, refreshToken: res.refresh_token };
        persistTokens(next);
        return next.accessToken;
      } catch (err: unknown) {
        if (err instanceof MasterApiError && (err.status === 401 || err.status === 403)) {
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
    async (access: string) => {
      const profile = await masterRequest<MasterMeResponse>('/admin/v1/me', {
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
        const parsed = JSON.parse(e.newValue) as StoredMasterTokens;
        tokensRef.current = parsed;
        setTokens(parsed);
      } catch {
        // ignore malformed storage value
      }
    };
    window.addEventListener('storage', onStorage);

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      setLoading(false);
      return () => window.removeEventListener('storage', onStorage);
    }
    try {
      const parsed = JSON.parse(raw) as StoredMasterTokens;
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
    // Run bootstrap once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setSessionTokens = useCallback(
    async (next: StoredMasterTokens) => {
      persistTokens(next);
      await fetchMe(next.accessToken);
    },
    [fetchMe, persistTokens],
  );

  const authedFetch = useCallback(
    async <T,>(path: string, options?: { method?: string; body?: unknown }): Promise<T> => {
      return masterRequest<T>(path, {
        ...options,
        token: tokensRef.current?.accessToken ?? null,
        onUnauthorized: refreshAccessToken,
      });
    },
    [refreshAccessToken],
  );

  const logout = useCallback(async () => {
    const access = tokensRef.current?.accessToken;
    if (access) {
      await masterRequest('/admin/v1/auth/logout', {
        method: 'POST',
        token: access,
      }).catch(() => undefined);
    }
    persistTokens(null);
    setMe(null);
  }, [persistTokens]);

  return (
    <MasterAuthContext.Provider
      value={{
        loading,
        me,
        theme,
        setTheme: applyTheme,
        setSessionTokens,
        logout,
        authedFetch,
      }}
    >
      {children}
    </MasterAuthContext.Provider>
  );
}

export function useMasterAuth(): MasterAuthContextValue {
  const ctx = useContext(MasterAuthContext);
  if (!ctx) {
    throw new Error('useMasterAuth must be used within MasterAuthProvider');
  }
  return ctx;
}
