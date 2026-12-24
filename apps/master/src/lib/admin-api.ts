import type { PlatformCapability, PlatformRole } from '@counterdesk/contracts/permissions';
import type { ThemePresetKey } from '@counterdesk/ui-tokens';

function normalizeOrigin(raw: string | undefined, devFallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return process.env.NODE_ENV === 'production' ? '' : devFallback;
  }
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

export const MASTER_API_BASE_URL = normalizeOrigin(
  process.env['NEXT_PUBLIC_MASTER_API_URL'],
  'http://localhost:4000',
);

export const MASTER_APP_URL =
  normalizeOrigin(process.env['NEXT_PUBLIC_MASTER_ORIGIN'], 'http://localhost:3002') ||
  (typeof window !== 'undefined' ? window.location.origin : '');

export const TENANT_APP_URL = normalizeOrigin(
  process.env['NEXT_PUBLIC_TENANT_ORIGIN'],
  'http://localhost:3001',
);

export const DEFAULT_REQUEST_TIMEOUT_MS = 65_000;
export const DEFAULT_SLOW_THRESHOLD_MS = 3_500;

export function getMasterApiBaseUrl(): string {
  if (!MASTER_API_BASE_URL) {
    throw new MasterApiError(500, {
      code: 'misconfigured_api_url',
      message: 'NEXT_PUBLIC_MASTER_API_URL is not configured for this deployment.',
    });
  }
  return MASTER_API_BASE_URL;
}

export interface MasterApiErrorShape {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

export class MasterApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, detail: MasterApiErrorShape) {
    super(detail.message);
    this.status = status;
    this.code = detail.code;
  }
}

export function getMasterNetworkFailureMessage(): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You appear to be offline. Check your internet connection and try again.';
  }
  return 'Unable to connect to the server. Please check your connection and try again in a moment.';
}

export function getFriendlyMasterErrorMessage(err: unknown): string {
  if (err instanceof MasterApiError) {
    switch (err.code) {
      case 'request_timeout':
        return 'The server is taking longer than expected to wake up. Please try again.';
      case 'network_error':
        return err.message || getMasterNetworkFailureMessage();
      case 'server_unavailable':
        return 'The server is waking up or temporarily unavailable. Please try again in a moment.';
      case 'invalid_credentials':
        return 'Incorrect email or password. Please check your master admin credentials and try again.';
      case 'account_locked':
        return 'Too many failed sign-in attempts. Your account is temporarily locked for 15 minutes.';
      case 'mfa_required':
        return 'Enter your 6-digit authenticator code to continue.';
      case 'invalid_totp':
        return 'That authenticator code is invalid or expired. Please try again.';
      case 'wrong_app_token':
        return 'This console only accepts platform admin accounts.';
      case 'forbidden':
        return 'No access. Your platform role does not have permission for this action.';
      case 'unauthorized':
      case 'invalid_refresh_token':
      case 'refresh_token_expired':
      case 'token_reused':
        return 'Your session has expired. Please sign in again.';
      default:
        if (err.status >= 500 && err.message.startsWith('Request failed with status')) {
          return 'Something went wrong on the server. Please try again in a moment.';
        }
        return err.message || 'Unable to complete request. Please try again.';
    }
  }
  if (err instanceof Error) {
    if (err instanceof TypeError) {
      return getMasterNetworkFailureMessage();
    }
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}

export interface MasterMeResponse {
  appearance?: {
    theme_key?: ThemePresetKey;
  };
  security?: {
    master_otp_required?: boolean;
  };
  platform_user: {
    id: string;
    email: string;
    name: string;
    role: PlatformRole;
    mfa_enabled: boolean;
    mfa_required?: boolean;
    last_login_at: string | null;
  };
  permissions: Record<PlatformCapability, boolean>;
}

export async function masterRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    signal?: AbortSignal;
    timeoutMs?: number;
    slowThresholdMs?: number;
    onSlowStart?: () => void;
    onUnauthorized?: () => Promise<string | null>;
  } = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const slowThresholdMs = options.slowThresholdMs ?? DEFAULT_SLOW_THRESHOLD_MS;

  const doFetch = async (bearer?: string | null) => {
    const headers: Record<string, string> = {};
    if (bearer) {
      headers['Authorization'] = `Bearer ${bearer}`;
    }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const controller = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    const slowTimer = options.onSlowStart
      ? setTimeout(() => {
          options.onSlowStart?.();
        }, slowThresholdMs)
      : null;

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      return await fetch(`${getMasterApiBaseUrl()}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (err: unknown) {
      if (timedOut) {
        throw new MasterApiError(504, {
          code: 'request_timeout',
          message: 'The server is taking longer than expected to wake up. Please try again.',
        });
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof TypeError) {
        throw new MasterApiError(0, {
          code: 'network_error',
          message: getMasterNetworkFailureMessage(),
        });
      }
      throw err;
    } finally {
      if (slowTimer) clearTimeout(slowTimer);
      clearTimeout(timeoutTimer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  };

  let res = await doFetch(options.token);
  if (res.status === 401 && options.onUnauthorized) {
    const nextToken = await options.onUnauthorized();
    if (nextToken) {
      res = await doFetch(nextToken);
    }
  }

  if (!res.ok) {
    let detail: MasterApiErrorShape = {
      code: res.status >= 502 && res.status <= 504 ? 'server_unavailable' : 'request_failed',
      message:
        res.status >= 502 && res.status <= 504
          ? 'The server is waking up or temporarily unavailable. Please try again in a moment.'
          : `Request failed with status ${res.status}`,
    };
    try {
      const json = (await res.json()) as { error?: MasterApiErrorShape };
      if (json.error) {
        detail = json.error;
      }
    } catch {
      // ignore
    }
    throw new MasterApiError(res.status, detail);
  }

  return (await res.json()) as T;
}

export { minorToInput, parseMoneyToMinor } from '@counterdesk/contracts/domain';

export function formatMasterMoney(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
  }).format(amountMinor / 100);
}
