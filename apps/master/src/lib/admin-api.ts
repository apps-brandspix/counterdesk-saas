import type { PlatformCapability, PlatformRole } from '@counterdesk/contracts/permissions';

export const MASTER_API_BASE_URL =
  process.env['NEXT_PUBLIC_MASTER_API_URL'] ?? 'http://localhost:3000';

export function getMasterApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const { protocol, port, origin } = window.location;
    if ((protocol === 'http:' || protocol === 'https:') && origin !== 'null') {
      if (port !== '3001' && port !== '3002') {
        return origin;
      }
    }
  }
  return MASTER_API_BASE_URL;
}

export const TENANT_APP_URL =
  process.env['NEXT_PUBLIC_TENANT_ORIGIN'] ?? 'http://localhost:3000';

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

export interface MasterMeResponse {
  platform_user: {
    id: string;
    email: string;
    name: string;
    role: PlatformRole;
    mfa_enabled: boolean;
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
    const apiPath = path.startsWith('/admin/v1') ? `/api${path}` : path;
    try {
      return await fetch(`${getMasterApiBaseUrl()}${apiPath}`, {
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
          'Cannot reach the Counter Desk API server. Ensure the local server is running on http://localhost:3000 and try again.',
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
    let detail: MasterApiErrorShape = {
      code: 'request_failed',
      message: `Request failed with status ${res.status}`,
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

export function formatMasterMoney(amountMinor: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
  }).format(amountMinor / 100);
}
