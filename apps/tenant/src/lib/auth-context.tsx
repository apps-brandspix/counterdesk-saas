'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { TENANT_ROLES } from '@counterdesk/contracts/permissions';
import {
  DEFAULT_THEME_PRESET,
  getThemePreset,
  isValidThemePreset,
  type ThemeMode,
  type ThemePresetKey,
} from '@counterdesk/ui-tokens';
import {
  ApiClientError,
  apiRequest,
  getApiBaseUrl,
  getFriendlyTenantErrorMessage,
  type TenantMeResponse,
} from './api';

export interface SessionTokensInput {
  accessToken: string;
  refreshToken: string;
}

interface AuthContextValue {
  loading: boolean;
  wakingUp: boolean;
  bootError: string | null;
  retryBootstrap: () => void;
  accessToken: string | null;
  me: TenantMeResponse | null;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  accentTheme?: ThemePresetKey;
  previewAccentTheme?: (preset: ThemePresetKey, options?: { persist?: boolean }) => void;
  setSessionTokens: (tokens: SessionTokensInput) => Promise<TenantMeResponse>;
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
      timeoutMs?: number;
      slowThresholdMs?: number;
      onSlowStart?: () => void;
    },
  ) => Promise<T>;
}

const LEGACY_LOCAL_STORAGE_KEY = 'counterdesk_tenant_tokens';
export const TENANT_REFRESH_STORAGE_KEY = 'counterdesk_tenant_refresh_token';
const IMPERSONATION_TOKEN_KEY = 'counterdesk_impersonation_token';
const IMPERSONATION_EXPIRES_KEY = 'counterdesk_impersonation_expires';
const THEME_KEY = 'counterdesk_theme';
const ACCENT_THEME_KEY = 'servicecard_accent';

function syncAccentDom(preset: ThemePresetKey, persist = true) {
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

function syncThemeColorMeta(preset: ThemePresetKey, mode: ThemeMode) {
  if (typeof document === 'undefined') {
    return;
  }
  const def = getThemePreset(preset);
  const resolvedDark =
    mode === 'dark' ||
    (mode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const nextColor = resolvedDark ? def.dark.themeColor : def.light.themeColor;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])') ??
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', nextColor);
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isValidTenantRole(role: unknown): role is TenantMeResponse['role'] {
  return typeof role === 'string' && (TENANT_ROLES as readonly string[]).includes(role);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [wakingUp, setWakingUp] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const [me, setMe] = useState<TenantMeResponse | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const [accentTheme, setAccentThemeState] = useState<ThemePresetKey>(DEFAULT_THEME_PRESET);

  const applyAccentTheme = useCallback(
    (preset: ThemePresetKey, options?: { persist?: boolean }) => {
      const valid = isValidThemePreset(preset) ? preset : DEFAULT_THEME_PRESET;
      setAccentThemeState(valid);
      syncAccentDom(valid, options?.persist ?? false);
      syncThemeColorMeta(valid, theme);
    },
    [theme],
  );

  const applyTheme = useCallback(
    (mode: ThemeMode) => {
      setThemeState(mode);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(THEME_KEY, mode);
        const root = document.documentElement;
        if (mode === 'system') {
          delete root.dataset['theme'];
        } else {
          root.dataset['theme'] = mode;
        }
        syncThemeColorMeta(accentTheme, mode);
      }
    },
    [accentTheme],
  );

  const setTokensInMemoryAndRefresh = useCallback((next: SessionTokensInput | null) => {
    accessTokenRef.current = next?.accessToken ?? null;
    refreshTokenRef.current = next?.refreshToken ?? null;
    setAccessToken(next?.accessToken ?? null);

    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
      if (next?.refreshToken) {
        window.sessionStorage.setItem(TENANT_REFRESH_STORAGE_KEY, next.refreshToken);
      } else {
        window.sessionStorage.removeItem(TENANT_REFRESH_STORAGE_KEY);
      }
    }
  }, []);

  const clearSession = useCallback(() => {
    setTokensInMemoryAndRefresh(null);
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(IMPERSONATION_TOKEN_KEY);
      window.sessionStorage.removeItem(IMPERSONATION_EXPIRES_KEY);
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
          const res = await apiRequest<{ access_token: string; refresh_token: string }>(
            '/api/v1/auth/refresh',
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
          if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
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
      options?: { onSlowStart?: () => void; skipUnauthorizedRetry?: boolean },
    ): Promise<TenantMeResponse> => {
      const profile = await apiRequest<TenantMeResponse>('/api/v1/me', {
        token: access,
        onSlowStart: options?.onSlowStart,
        onUnauthorized: options?.skipUnauthorizedRetry ? undefined : () => refreshAccessToken(options),
      });
      if (!isValidTenantRole(profile.role)) {
        clearSession();
        throw new ApiClientError(403, {
          code: 'wrong_app_token',
          message: 'This account cannot be used in the shop app.',
        });
      }
      setMe(profile);
      const serverTheme =
        profile.active_tenant?.theme_key ?? profile.active_tenant?.settings?.theme_key;
      const nextAccent = isValidThemePreset(serverTheme) ? serverTheme : DEFAULT_THEME_PRESET;
      setAccentThemeState(nextAccent);
      syncAccentDom(nextAccent, true);
      syncThemeColorMeta(nextAccent, theme);
      return profile;
    },
    [clearSession, refreshAccessToken, theme],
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

    const impToken = window.sessionStorage.getItem(IMPERSONATION_TOKEN_KEY);
    if (impToken) {
      accessTokenRef.current = impToken;
      refreshTokenRef.current = null;
      setAccessToken(impToken);
      try {
        await fetchMe(impToken, {
          onSlowStart: () => setWakingUp(true),
          skipUnauthorizedRetry: true,
        });
      } catch {
        window.sessionStorage.removeItem(IMPERSONATION_TOKEN_KEY);
        window.sessionStorage.removeItem(IMPERSONATION_EXPIRES_KEY);
        accessTokenRef.current = null;
        setAccessToken(null);
        setMe(null);
      } finally {
        setWakingUp(false);
        setLoading(false);
      }
      return;
    }

    const storedRefresh = window.sessionStorage.getItem(TENANT_REFRESH_STORAGE_KEY);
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
        // Refresh returned 401/403 (already cleared) OR failed transiently
        if (refreshTokenRef.current) {
          setBootError('Unable to reach the server to restore your session. Please try again.');
        }
        return;
      }
      await fetchMe(refreshedAccess, {
        onSlowStart: () => setWakingUp(true),
      });
    } catch (err: unknown) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        clearSession();
      } else {
        setBootError(getFriendlyTenantErrorMessage(err));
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
    async (next: SessionTokensInput): Promise<TenantMeResponse> => {
      setTokensInMemoryAndRefresh(next);
      setBootError(null);
      return fetchMe(next.accessToken);
    },
    [fetchMe, setTokensInMemoryAndRefresh],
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
      accessTokenRef.current = token;
      setAccessToken(token);
      await fetchMe(token, { skipUnauthorizedRetry: true });
    },
    [fetchMe],
  );

  const exitImpersonation = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(IMPERSONATION_TOKEN_KEY);
      window.sessionStorage.removeItem(IMPERSONATION_EXPIRES_KEY);
      const storedRefresh = window.sessionStorage.getItem(TENANT_REFRESH_STORAGE_KEY);
      if (storedRefresh) {
        refreshTokenRef.current = storedRefresh;
        accessTokenRef.current = null;
        setAccessToken(null);
        void refreshAccessToken().then((nextAccess) => {
          if (nextAccess) {
            void fetchMe(nextAccess).catch(() => undefined);
          }
        });
        return;
      }
    }
    clearSession();
  }, [clearSession, fetchMe, refreshAccessToken]);

  const refreshMe = useCallback(async () => {
    const access = accessTokenRef.current;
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
        timeoutMs?: number;
        slowThresholdMs?: number;
        onSlowStart?: () => void;
      },
    ): Promise<T> => {
      try {
        return await apiRequest<T>(path, {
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
        if (err instanceof ApiClientError && err.status === 401) {
          clearSession();
        }
        throw err;
      }
    },
    [clearSession, refreshAccessToken],
  );

  const switchTenant = useCallback(
    async (tenantId: string): Promise<TenantMeResponse> => {
      const res = await authedFetch<{ access_token: string; refresh_token: string }>(
        '/api/v1/auth/switch-tenant',
        { method: 'POST', body: { tenant_id: tenantId } },
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('counterdesk:auth-cleared'));
      }
      return setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
    },
    [authedFetch, setSessionTokens],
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
        await apiRequest('/api/v1/auth/logout', {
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
        const res = await fetch(`${getApiBaseUrl()}/api/v1/events/stream`, {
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
  }, [me, accessToken, refreshMe]);

  return (
    <AuthContext.Provider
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
