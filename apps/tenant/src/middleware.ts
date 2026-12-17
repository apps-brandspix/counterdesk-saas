import { NextResponse, type NextRequest } from 'next/server';

const rawApiOrigin = process.env['NEXT_PUBLIC_TENANT_API_URL'];
if (!rawApiOrigin && process.env.NODE_ENV === 'production') {
  throw new Error('NEXT_PUBLIC_TENANT_API_URL is required in production');
}
const apiOrigin = rawApiOrigin ?? 'http://localhost:4000';

export function buildCspHeader(params: {
  nonce: string;
  isDev: boolean;
  connectOrigin?: string;
}): string {
  const scriptSrc = params.isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : `script-src 'self' 'nonce-${params.nonce}' 'strict-dynamic'`;
  const connect = params.connectOrigin ?? apiOrigin;
  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${connect}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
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
