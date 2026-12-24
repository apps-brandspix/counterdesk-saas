'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { PLATFORM_ROLES } from '@counterdesk/contracts/permissions';
import {
  DEFAULT_THEME_PRESET,
  isValidThemePreset,
  type ThemeMode,
  type ThemePresetKey,
} from '@counterdesk/ui-tokens';
import {
  MasterApiError,
  getFriendlyMasterErrorMessage,
  getMasterApiBaseUrl,
  masterRequest,
  type MasterMeResponse,
} from './admin-api';

export interface MasterSessionTokensInput {
  accessToken: string;
  refreshToken: string;
}

interface MasterAuthContextValue {
  loading: boolean;
  wakingUp: boolean;
  bootError: string | null;
  retryBootstrap: () => void;
  accessToken: string | null;
  me: MasterMeResponse | null;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  accentTheme?: ThemePresetKey;
  previewAccentTheme?: (preset: ThemePresetKey, options?: { persist?: boolean }) => void;
  setSessionTokens: (tokens: MasterSessionTokensInput) => Promise<MasterMeResponse>;
  logout: () => Promise<void>;
  authedFetch: <T>(
    path: string,
    options?: {
      method?: string;
      body?: unknown;
      signal?: AbortSignal;
      timeoutMs?: number;
      slowThresholdMs?: number;
      onSlowStart?: () => void;
    },
  ) => Promise<T>;
}

const LEGACY_LOCAL_STORAGE_KEY = 'counterdesk_master_tokens';
export const MASTER_REFRESH_STORAGE_KEY = 'counterdesk_master_refresh_token';
const THEME_KEY = 'counterdesk_master_theme';
const ACCENT_THEME_KEY = 'servicecard_master_accent';

function syncMasterAccentDom(preset: ThemePresetKey, persist = true) {
  if (typeof window === 'undefined') {
    return;
  }
  const root = document.documentElement;
  if (preset === DEFAULT_THEME_PRESET) {
    delete root.dataset['accent'];
    if (persist) {
      window.localStorage.removeItem(ACCENT_THEME_KEY);
    }
  } else {
    root.dataset['accent'] = preset;
    if (persist) {
      window.localStorage.setItem(ACCENT_THEME_KEY, preset);
    }
  }
}

const MasterAuthContext = createContext<MasterAuthContextValue | null>(null);

function isValidPlatformRole(role: unknown): role is MasterMeResponse['platform_user']['role'] {
  return typeof role === 'string' && (PLATFORM_ROLES as readonly string[]).includes(role);
}

export function MasterAuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [wakingUp, setWakingUp] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const [me, setMe] = useState<MasterMeResponse | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const [accentTheme, setAccentThemeState] = useState<ThemePresetKey>(DEFAULT_THEME_PRESET);

  const applyAccentTheme = useCallback(
    (preset: ThemePresetKey, options?: { persist?: boolean }) => {
      const valid = isValidThemePreset(preset) ? preset : DEFAULT_THEME_PRESET;
      setAccentThemeState(valid);
      syncMasterAccentDom(valid, options?.persist ?? false);
    },
    [],
  );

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

  const setTokensInMemoryAndRefresh = useCallback((next: MasterSessionTokensInput | null) => {
    accessTokenRef.current = next?.accessToken ?? null;
    refreshTokenRef.current = next?.refreshToken ?? null;
    setAccessToken(next?.accessToken ?? null);

    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
      if (next?.refreshToken) {
        window.sessionStorage.setItem(MASTER_REFRESH_STORAGE_KEY, next.refreshToken);
      } else {
        window.sessionStorage.removeItem(MASTER_REFRESH_STORAGE_KEY);
      }
    }
  }, []);

  const clearSession = useCallback(() => {
    setTokensInMemoryAndRefresh(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(ACCENT_THEME_KEY);
      delete document.documentElement.dataset['accent'];
      window.dispatchEvent(new CustomEvent('counterdesk:auth-cleared'));
    }
    setAccentThemeState(DEFAULT_THEME_PRESET);
    setMe(null);
  }, [setTokensInMemoryAndRefresh]);

  const refreshAccessToken = useCallback(
    async (options?: { onSlowStart?: () => void }): Promise<string | null> => {
      if (refreshPromiseRef.current) {
        return refreshPromiseRef.current;
      }
      const currentRefresh = refreshTokenRef.current;
      if (!currentRefresh) {
        return null;
      }
      const promise = (async () => {
        try {
          const res = await masterRequest<{ access_token: string; refresh_token: string }>(
            '/admin/v1/auth/refresh',
            {
              method: 'POST',
              body: { refresh_token: currentRefresh },
              onSlowStart: options?.onSlowStart,
            },
          );
          setTokensInMemoryAndRefresh({
            accessToken: res.access_token,
            refreshToken: res.refresh_token,
          });
          return res.access_token;
        } catch (err: unknown) {
          if (err instanceof MasterApiError && (err.status === 401 || err.status === 403)) {
            clearSession();
          }
          return null;
        } finally {
          refreshPromiseRef.current = null;
        }
      })();
      refreshPromiseRef.current = promise;
      return promise;
    },
    [clearSession, setTokensInMemoryAndRefresh],
  );

  const fetchMe = useCallback(
    async (
      access: string,
      options?: { onSlowStart?: () => void },
    ): Promise<MasterMeResponse> => {
      const profile = await masterRequest<MasterMeResponse>('/admin/v1/me', {
        token: access,
        onSlowStart: options?.onSlowStart,
        onUnauthorized: () => refreshAccessToken(options),
      });
      if (!isValidPlatformRole(profile.platform_user?.role)) {
        clearSession();
        throw new MasterApiError(403, {
          code: 'wrong_app_token',
          message: 'This console only accepts platform admin accounts.',
        });
      }
      setMe(profile);
      const serverTheme = profile.appearance?.theme_key;
      const nextAccent = isValidThemePreset(serverTheme) ? serverTheme : DEFAULT_THEME_PRESET;
      setAccentThemeState(nextAccent);
      syncMasterAccentDom(nextAccent, true);
      return profile;
    },
    [clearSession, refreshAccessToken],
  );

  const runBootstrap = useCallback(async () => {
    if (typeof window === 'undefined') {
      return;
    }

    setLoading(true);
    setBootError(null);
    setWakingUp(false);

    // Ensure no tokens ever persist in localStorage
    window.localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);

    const storedRefresh = window.sessionStorage.getItem(MASTER_REFRESH_STORAGE_KEY);
    if (!storedRefresh) {
      setLoading(false);
      return;
    }

    refreshTokenRef.current = storedRefresh;
    try {
      const refreshedAccess = await refreshAccessToken({
        onSlowStart: () => setWakingUp(true),
      });
      if (!refreshedAccess) {
        if (refreshTokenRef.current) {
          setBootError('Unable to reach the server to restore your session. Please try again.');
        }
        return;
      }
      await fetchMe(refreshedAccess, {
        onSlowStart: () => setWakingUp(true),
      });
    } catch (err: unknown) {
      if (err instanceof MasterApiError && (err.status === 401 || err.status === 403)) {
        clearSession();
      } else {
        setBootError(getFriendlyMasterErrorMessage(err));
      }
    } finally {
      setWakingUp(false);
      setLoading(false);
    }
  }, [clearSession, fetchMe, refreshAccessToken]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const savedTheme = window.localStorage.getItem(THEME_KEY) as ThemeMode | null;
    if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
      applyTheme(savedTheme);
    }
    const savedAccent = window.localStorage.getItem(ACCENT_THEME_KEY);
    if (isValidThemePreset(savedAccent)) {
      applyAccentTheme(savedAccent, { persist: false });
    }
    void runBootstrap();
  }, []);

  const retryBootstrap = useCallback(() => {
    void runBootstrap();
  }, [runBootstrap]);

  const setSessionTokens = useCallback(
    async (next: MasterSessionTokensInput): Promise<MasterMeResponse> => {
      setTokensInMemoryAndRefresh(next);
      setBootError(null);
      return fetchMe(next.accessToken);
    },
    [fetchMe, setTokensInMemoryAndRefresh],
  );

  const authedFetch = useCallback(
    async <T,>(
      path: string,
      options?: {
        method?: string;
        body?: unknown;
        signal?: AbortSignal;
        timeoutMs?: number;
        slowThresholdMs?: number;
        onSlowStart?: () => void;
      },
    ): Promise<T> => {
      try {
        return await masterRequest<T>(path, {
          ...options,
          token: accessTokenRef.current,
          onUnauthorized: async () => {
            const next = await refreshAccessToken({ onSlowStart: options?.onSlowStart });
            if (!next) {
              clearSession();
            }
            return next;
          },
        });
      } catch (err: unknown) {
        if (err instanceof MasterApiError && err.status === 401) {
          clearSession();
        }
        throw err;
      }
    },
    [clearSession, refreshAccessToken],
  );

  const logout = useCallback(async () => {
    const access = accessTokenRef.current;
    const refreshToken = refreshTokenRef.current;
    if (access || refreshToken) {
      let bearer = access;
      if (!bearer && refreshToken) {
        bearer = await refreshAccessToken().catch(() => null);
      }
      if (bearer) {
        await masterRequest('/admin/v1/auth/logout', {
          method: 'POST',
          token: bearer,
          body: { refresh_token: refreshTokenRef.current ?? refreshToken ?? undefined },
          onUnauthorized: () => refreshAccessToken(),
          timeoutMs: 10_000,
        }).catch(() => undefined);
      }
    }
    clearSession();
  }, [clearSession, refreshAccessToken]);

  useEffect(() => {
    if (typeof window === 'undefined' || !me || !accessToken) {
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const connect = async () => {
      try {
        const res = await fetch(`${getMasterApiBaseUrl()}/admin/v1/events/stream`, {
          headers: { Authorization: `Bearer ${accessToken}` },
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
  }, [me, accessToken]);

  return (
    <MasterAuthContext.Provider
      value={{
        loading,
        wakingUp,
        bootError,
        retryBootstrap,
        accessToken,
        me,
        theme,
        setTheme: applyTheme,
        accentTheme,
        previewAccentTheme: applyAccentTheme,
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
