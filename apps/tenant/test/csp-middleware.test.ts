import { describe, expect, it } from 'vitest';
import { buildCspHeader } from '../src/middleware';

describe('CSP header builder (F-16)', () => {
  it('uses nonce and omits unsafe-eval and unsafe-inline from script-src in production', () => {
    const csp = buildCspHeader({
      nonce: 'abc123==',
      isDev: false,
      connectOrigin: 'https://api.counterdesk.in',
    });
    expect(csp).toContain("script-src 'self' 'nonce-abc123==' 'strict-dynamic'");
    expect(csp).not.toContain("'unsafe-eval'");
    const scriptDirective = csp.split(';').find((d) => d.trim().startsWith('script-src'));
    expect(scriptDirective).not.toContain("'unsafe-inline'");
  });

  it('allows unsafe-eval in development only', () => {
    const csp = buildCspHeader({
      nonce: 'dev-nonce',
      isDev: true,
      connectOrigin: 'http://localhost:3000',
    });
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
  });
});
