import type { CardStatusKey } from '@counterdesk/contracts/domain';
import type {
  AccessScope,
  TenantCapability,
  TenantRole,
} from '@counterdesk/contracts/permissions';

const rawTenantApiUrl = process.env['NEXT_PUBLIC_TENANT_API_URL'];
if (!rawTenantApiUrl && process.env.NODE_ENV === 'production') {
  throw new Error('NEXT_PUBLIC_TENANT_API_URL is required in production');
}
export const API_BASE_URL = rawTenantApiUrl ?? 'http://localhost:4000';

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const { protocol, port, origin } = window.location;
    if ((protocol === 'http:' || protocol === 'https:') && origin !== 'null') {
      if (port !== '3001' && port !== '3002') {
        return origin;
      }
    }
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
    settings: {
      phone?: string;
      address?: string;
      whatsapp_app?: 'whatsapp' | 'whatsapp_business';
      hide_clinic_notes?: boolean;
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
    onUnauthorized?: () => Promise<string | null>;
  } = {},
): Promise<T> {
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

    try {
      return await fetch(`${getApiBaseUrl()}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: options.signal,
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof TypeError) {
        throw new Error(
          `Cannot reach the Counter Desk API server (${getApiBaseUrl()}). Ensure the API server is running and try again.`,
        );
      }
      throw err;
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
      code: 'request_failed',
      message: `Request failed with status ${res.status}`,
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
