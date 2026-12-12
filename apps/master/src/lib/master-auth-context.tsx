'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ThemeMode } from '@counterdesk/ui-tokens';
import { masterRequest, type MasterMeResponse } from './admin-api';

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
      const res = await masterRequest<{ access_token: string; refresh_token: string }>(
        '/admin/v1/auth/refresh',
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

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      setLoading(false);
      return;
    }
    try {
      const parsed = JSON.parse(raw) as StoredMasterTokens;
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
        token: tokens?.accessToken ?? null,
        onUnauthorized: refreshAccessToken,
      });
    },
    [tokens?.accessToken, refreshAccessToken],
  );

  const logout = useCallback(async () => {
    if (tokens?.accessToken) {
      await masterRequest('/admin/v1/auth/logout', {
        method: 'POST',
        token: tokens.accessToken,
      }).catch(() => undefined);
    }
    persistTokens(null);
    setMe(null);
  }, [tokens?.accessToken, persistTokens]);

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
