import { beforeEach, describe, expect, it } from 'vitest';
import { createD1 } from '../test/d1';

const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
const DAY = 86400;

async function call(path: string, opts: { method?: string; as?: string; body?: unknown; raw?: Uint8Array } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.raw) headers['content-type'] = 'image/gif';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined) }), env(), exec);
  const type = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, data: type.includes('json') ? ((await res.json()) as any) : await res.arrayBuffer() };
}
function user(login: string) {
  const t = Math.floor(Date.now() / 1000);
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'user', ?)").run(login, login, t - 30 * DAY).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, t + DAY);
  return 'tok-' + login;
}
/** Минимальный корректный GIF89a 2×2 из двух кадров. */
function gif2() {
  const frame = [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00];
  return new Uint8Array([...new TextEncoder().encode('GIF89a'), 2, 0, 2, 0, 0x80, 0, 0, 255, 0, 0, 0, 0, 255, ...frame, ...frame, 0x3b]);
}

beforeEach(() => { D1 = createD1(); });

describe('animated avatars and banners', () => {
  it('stores and serves GIF as is', async () => {
    const a = user('alice');
    for (const kind of ['avatar', 'banner'] as const) {
      const bytes = gif2();
      const r = await call('/api/me/' + kind, { method: 'PUT', as: a, raw: bytes });
      expect(r.status).toBe(200);
      const got = await call(r.data[kind]);
      expect(got.status).toBe(200);
      expect(got.headers.get('content-type')).toBe('image/gif');
      expect(new Uint8Array(got.data as ArrayBuffer)).toEqual(bytes);
    }
  });
});
