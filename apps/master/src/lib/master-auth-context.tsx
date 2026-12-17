'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ThemeMode } from '@counterdesk/ui-tokens';
import {
  MasterApiError,
  getMasterApiBaseUrl,
  masterRequest,
  type MasterMeResponse,
} from './admin-api';

interface StoredMasterTokens {
  accessToken: string;
  refreshToken: string;
}

interface MasterAuthContextValue {
  loading: boolean;
  me: MasterMeResponse | null;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  setSessionTokens: (tokens: StoredMasterTokens) => Promise<MasterMeResponse>;
  logout: () => Promise<void>;
  authedFetch: <T>(
    path: string,
    options?: { method?: string; body?: unknown; signal?: AbortSignal },
  ) => Promise<T>;
}

const STORAGE_KEY = 'counterdesk_master_tokens';
const THEME_KEY = 'counterdesk_master_theme';

const MasterAuthContext = createContext<MasterAuthContextValue | null>(null);

export function MasterAuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const tokensRef = useRef<StoredMasterTokens | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const [me, setMe] = useState<MasterMeResponse | null>(null);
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

  const persistTokens = useCallback((next: StoredMasterTokens | null) => {
    tokensRef.current = next;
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
    async (access: string): Promise<MasterMeResponse> => {
      const profile = await masterRequest<MasterMeResponse>('/admin/v1/me', {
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
        setMe(null);
        return;
      }
      try {
        const parsed = JSON.parse(e.newValue) as StoredMasterTokens;
        tokensRef.current = parsed;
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
    async (next: StoredMasterTokens): Promise<MasterMeResponse> => {
      persistTokens(next);
      return fetchMe(next.accessToken);
    },
    [fetchMe, persistTokens],
  );

  const authedFetch = useCallback(
    async <T,>(
      path: string,
      options?: { method?: string; body?: unknown; signal?: AbortSignal },
    ): Promise<T> => {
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
    const refreshToken = tokensRef.current?.refreshToken;
    if (access) {
      await masterRequest('/admin/v1/auth/logout', {
        method: 'POST',
        token: access,
        body: { refresh_token: refreshToken },
      }).catch(() => undefined);
    }
    persistTokens(null);
    setMe(null);
  }, [persistTokens]);

  useEffect(() => {
    if (typeof window === 'undefined' || !me || !tokensRef.current?.accessToken) {
      return;
    }
    const token = tokensRef.current.accessToken;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const connect = async () => {
      try {
        const res = await fetch(`${getMasterApiBaseUrl()}/admin/v1/events/stream`, {
          headers: { Authorization: `Bearer ${token}` },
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
  }, [me]);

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
