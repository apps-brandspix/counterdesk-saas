import { NextResponse, type NextRequest } from 'next/server';

const isProduction = process.env.NODE_ENV === 'production';

export function safeParseOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return null;
  }
}

function getConfiguredApiOrigin(): string | null {
  return (
    safeParseOrigin(process.env['NEXT_PUBLIC_TENANT_API_URL']) ??
    (isProduction ? null : 'http://localhost:4000')
  );
}

function getConfiguredAppOrigin(): string | null {
  const vercelHost =
    process.env['VERCEL_PROJECT_PRODUCTION_URL'] ?? process.env['VERCEL_URL'];
  return (
    safeParseOrigin(process.env['NEXT_PUBLIC_TENANT_ORIGIN']) ??
    safeParseOrigin(vercelHost)
  );
}

function getConnectSources(params: {
  isDev: boolean;
  connectOrigin?: string;
  appOrigin?: string | null;
}): string[] {
  const sources = new Set<string>(["'self'"]);
  const primary = params.connectOrigin
    ? safeParseOrigin(params.connectOrigin)
    : getConfiguredApiOrigin();

  if (primary) {
    sources.add(primary);
    if (params.isDev && primary.includes('://localhost')) {
      sources.add(primary.replace('://localhost', '://127.0.0.1'));
    }
  }

  if (!params.connectOrigin) {
    const appOrigin =
      params.appOrigin ??
      getConfiguredAppOrigin() ??
      (params.isDev ? 'http://localhost:3001' : null);
    if (appOrigin) {
      sources.add(appOrigin);
    }
  }

  return Array.from(sources);
}

export function buildCspHeader(params: {
  nonce: string;
  isDev: boolean;
  connectOrigin?: string;
  appOrigin?: string | null;
}): string {
  const scriptSrc = params.isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : `script-src 'self' 'nonce-${params.nonce}' 'strict-dynamic'`;
  const connectSources = getConnectSources(params);
  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCspHeader({
    nonce,
    isDev: process.env.NODE_ENV !== 'production',
    appOrigin: getConfiguredAppOrigin() ?? request.nextUrl.origin,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
