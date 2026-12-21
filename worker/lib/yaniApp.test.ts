import { afterEach, describe, expect, it, vi } from 'vitest';
import { setYaniApp, yani } from './yani';

afterEach(() => { vi.unstubAllGlobals(); setYaniApp(''); });

describe('Yummy application token', () => {
  it('sends X-Application only when the token is configured', async () => {
    const seen: (string | null)[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => { seen.push(new Headers(init.headers).get('x-application')); return new Response('{"response":[]}'); });
    await yani('/anime?a=1', 0);
    setYaniApp(' public-token ');
    await yani('/anime?a=2', 0);
    expect(seen).toEqual([null, 'public-token']);
  });
});
