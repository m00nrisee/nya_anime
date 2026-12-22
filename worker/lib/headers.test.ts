import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { protectApi } from '../index';

describe('заголовки защиты', () => {
  it('страницы и файлы сайта: CSP, запрет фреймов, HSTS', () => {
    const h = readFileSync(fileURLToPath(String(new URL('../../public/_headers', import.meta.url))), 'utf8');
    expect(h).toMatch(/^\/\*$/m);
    const csp = h.match(/Content-Security-Policy: (.+)/)?.[1] ?? '';
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/'unsafe-eval'/);
    expect(h).toContain('X-Frame-Options: DENY');
    expect(h).toContain('X-Content-Type-Options: nosniff');
    expect(h).toContain('Strict-Transport-Security: max-age=31536000');
  });
  it('ответы API: no-store, nosniff, DENY, HSTS', () => {
    const r = protectApi(new Response('{}'));
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('x-frame-options')).toBe('DENY');
    expect(r.headers.get('strict-transport-security')).toBe('max-age=31536000');
  });
});
