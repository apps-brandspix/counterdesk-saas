import type { CardStatusKey } from '@counterdesk/contracts/domain';
import type {
  AccessScope,
  TenantCapability,
  TenantRole,
} from '@counterdesk/contracts/permissions';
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

export const API_BASE_URL = normalizeOrigin(
  process.env['NEXT_PUBLIC_TENANT_API_URL'],
  'http://localhost:4000',
);

export const TENANT_APP_URL =
  normalizeOrigin(process.env['NEXT_PUBLIC_TENANT_ORIGIN'], 'http://localhost:3001') ||
  (typeof window !== 'undefined' ? window.location.origin : '');

export const DEFAULT_REQUEST_TIMEOUT_MS = 65_000;
export const DEFAULT_SLOW_THRESHOLD_MS = 3_500;

export function getApiBaseUrl(): string {
  if (!API_BASE_URL) {
    throw new ApiClientError(500, {
      code: 'misconfigured_api_url',
      message: 'NEXT_PUBLIC_TENANT_API_URL is not configured for this deployment.',
    });
  }
  return API_BASE_URL;
}

export interface ApiErrorShape {
  code: string;
  message: string;
  fields?: Record<string, string>;
  current_record?: unknown;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;
  readonly currentRecord?: unknown;

  constructor(status: number, detail: ApiErrorShape) {
    super(detail.message);
    this.status = status;
    this.code = detail.code;
    this.fields = detail.fields;
    this.currentRecord = detail.current_record;
  }
}

export function getNetworkFailureMessage(): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You appear to be offline. Check your internet connection and try again.';
  }
  return 'Unable to connect to the server. Please check your connection and try again in a moment.';
}

export function getFriendlyTenantErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case 'request_timeout':
        return 'The server is taking longer than expected to wake up. Please try again.';
      case 'network_error':
        return err.message || getNetworkFailureMessage();
      case 'server_unavailable':
        return 'The server is waking up or temporarily unavailable. Please try again in a moment.';
      case 'invalid_credentials':
        return 'Incorrect email/phone or password. Please check your details and try again.';
      case 'account_locked':
        return 'Too many failed sign-in attempts. Your account is temporarily locked for 15 minutes.';
      case 'tenant_suspended':
      case 'workspace_suspended':
        return 'This shop workspace is suspended (read-only). Contact your shop owner or support to reactivate.';
      case 'membership_inactive':
      case 'account_inactive':
      case 'user_deactivated':
        return 'Your employee account has been deactivated. Contact your shop owner for access.';
      case 'wrong_app_token':
        return 'This account cannot be used in the shop app. Sign in with a shop account.';
      case 'forbidden':
        return 'No access. Your current role does not have permission for this action.';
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
      return getNetworkFailureMessage();
    }
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}

export interface PresetInfo {
  key: string;
  label: string;
  practitioner_label: string;
  card_label: string;
  item_label: string;
  issue_label: string;
  search_hint: string;
  card_prefix: string;
  services: string[];
  card_statuses: Array<{ key: CardStatusKey; label: string }>;
  has_visits: boolean;
  has_warranty: boolean;
}

export interface TenantMeResponse {
  user: {
    id: string;
    name: string;
    email: string | null;
    phone_e164: string | null;
    mfa_enabled: boolean;
  };
  memberships: Array<{
    id: string;
    tenant_id: string;
    tenant_name: string;
    tenant_status: string;
    role: TenantRole;
  }>;
  active_tenant: {
    id: string;
    name: string;
    card_prefix: string;
    country_code: string;
    timezone: string;
    currency: string;
    status: 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled';
    trial_ends_at: string | null;
    theme_key?: ThemePresetKey;
    settings: {
      phone?: string;
      address?: string;
      whatsapp_app?: 'whatsapp' | 'whatsapp_business';
      hide_clinic_notes?: boolean;
      theme_key?: ThemePresetKey;
    };
  } | null;
  preset: PresetInfo | null;
  plan: {
    code: string;
    name: string;
    limits: {
      max_users: number | null;
      max_appointments_per_month: number | null;
      max_open_cards: number | null;
    };
    features: Record<string, unknown>;
  } | null;
  usage: {
    users: number;
    appointments_this_month: number;
    open_cards: number;
  };
  role: TenantRole;
  permissions: Record<TenantCapability, AccessScope>;
  session: {
    is_read_only: boolean;
    impersonated_by: string | null;
  };
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    idempotencyKey?: string;
    ifMatch?: number;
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
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    if (options.ifMatch !== undefined) {
      headers['If-Match'] = String(options.ifMatch);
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
      return await fetch(`${getApiBaseUrl()}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (err: unknown) {
      if (timedOut) {
        throw new ApiClientError(504, {
          code: 'request_timeout',
          message: 'The server is taking longer than expected to wake up. Please try again.',
        });
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof TypeError) {
        throw new ApiClientError(0, {
          code: 'network_error',
          message: getNetworkFailureMessage(),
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
    let detail: ApiErrorShape = {
      code: res.status >= 502 && res.status <= 504 ? 'server_unavailable' : 'request_failed',
      message:
        res.status >= 502 && res.status <= 504
          ? 'The server is waking up or temporarily unavailable. Please try again in a moment.'
          : `Request failed with status ${res.status}`,
    };
    try {
      const json = (await res.json()) as { error?: ApiErrorShape };
      if (json.error) {
        detail = json.error;
      }
    } catch {
      // ignore non-JSON errors
    }
    throw new ApiClientError(res.status, detail);
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('text/csv')) {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}
