import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';

vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id, poster: null, episodes: { count: 12, aired: 12, next: null, prev: null }, durationMin: 24, genres: ['Драма'], kind: 'ТВ', kindAlias: 'tv', year: 2020, malId: 1000 + Number(id), viewingOrder: [], ratings: {} }),
}));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  return { status: res.status, data: (await res.json()) as any };
}
function user(login: string) {
  const t = Math.floor(Date.now() / 1000);
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'admin', ?)").run(login, login, t).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, t + 86400);
  return 'tok-' + login;
}
beforeEach(() => { D1 = createD1(); });

describe('избранное без списка', () => {
  it('сердечко не добавляет в «В планах» и переезжает в запись при добавлении в список', async () => {
    const u = user('mira');
    expect((await call('/api/favorites/7', { method: 'PUT', as: u, body: { on: true } })).data).toEqual({ entry: null, favorite: true });
    expect((await call('/api/entries', { as: u })).data.items).toHaveLength(0);
    expect((await call('/api/favorites/only', { as: u })).data.items.map((x: any) => x.animeId)).toEqual([7]);
    const page = await call('/api/anime/7', { as: u });
    expect(page.data.favOnly).toBe(true);
    expect(page.data.archive).toBeUndefined();

    const e = await call('/api/entries/7', { method: 'PUT', as: u, body: { status: 'watching' } });
    expect(e.data.entry.favorite).toBe(true);
    expect((await call('/api/favorites/only', { as: u })).data.items).toHaveLength(0);

    // Убрали из списка — в избранном остаётся
    await call('/api/entries/7', { method: 'DELETE', as: u });
    expect((await call('/api/favorites/only', { as: u })).data.items).toHaveLength(1);
    expect((await call('/api/favorites/7', { method: 'PUT', as: u, body: { on: false } })).data.favorite).toBe(false);
    expect((await call('/api/favorites/only', { as: u })).data.items).toHaveLength(0);
  });

  it('у тайтла в списке сердечко ставится в саму запись', async () => {
    const u = user('mira');
    await call('/api/entries/8', { method: 'PUT', as: u, body: { status: 'completed' } });
    const r = await call('/api/favorites/8', { method: 'PUT', as: u, body: { on: true } });
    expect(r.data.entry).toMatchObject({ status: 'completed', favorite: true });
    expect((await call('/api/favorites/only', { as: u })).data.items).toHaveLength(0);
  });
});
