import { describe, expect, it } from 'vitest';
import { buildCspHeader } from '../src/middleware';

describe('CSP header builder (F-16)', () => {
  it('uses nonce, normalized connect-src origin, and omits unsafe-eval and unsafe-inline from script-src in production', () => {
    const csp = buildCspHeader({
      nonce: 'abc123==',
      isDev: false,
      connectOrigin: 'https://counterdesk-saas.onrender.com/',
    });
    expect(csp).toContain("script-src 'self' 'nonce-abc123==' 'strict-dynamic'");
    expect(csp).toContain("connect-src 'self' https://counterdesk-saas.onrender.com;");
    expect(csp).not.toContain("'unsafe-eval'");
    const scriptDirective = csp.split(';').find((d) => d.trim().startsWith('script-src'));
    expect(scriptDirective).not.toContain("'unsafe-inline'");
  });

  it('allows unsafe-eval and 127.0.0.1 counterpart in development only', () => {
    const csp = buildCspHeader({
      nonce: 'dev-nonce',
      isDev: true,
      connectOrigin: 'http://localhost:4000',
    });
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(csp).toContain("connect-src 'self' http://localhost:4000 http://127.0.0.1:4000");
  });
});
