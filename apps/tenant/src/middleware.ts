import { NextResponse, type NextRequest } from 'next/server';

const isProduction = process.env.NODE_ENV === 'production';

function resolveOriginValue(raw: string | undefined, name: string, devFallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) {
    if (isProduction) {
      throw new Error(`${name} is required in production`);
    }
    return devFallback;
  }
  return new URL(trimmed).origin;
}

const apiOrigin = resolveOriginValue(
  process.env['NEXT_PUBLIC_TENANT_API_URL'],
  'NEXT_PUBLIC_TENANT_API_URL',
  'http://localhost:4000',
);
const tenantOrigin = resolveOriginValue(
  process.env['NEXT_PUBLIC_TENANT_ORIGIN'],
  'NEXT_PUBLIC_TENANT_ORIGIN',
  'http://localhost:3001',
);

function getConnectSources(params: { isDev: boolean; connectOrigin?: string }): string[] {
  const primary = params.connectOrigin ? new URL(params.connectOrigin).origin : apiOrigin;
  const sources = new Set<string>(["'self'", primary]);
  if (!params.connectOrigin) {
    sources.add(tenantOrigin);
  }
  if (params.isDev && primary.includes('://localhost')) {
    sources.add(primary.replace('://localhost', '://127.0.0.1'));
  }
  return Array.from(sources);
}

export function buildCspHeader(params: {
  nonce: string;
  isDev: boolean;
  connectOrigin?: string;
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
