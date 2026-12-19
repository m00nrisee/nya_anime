import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';

vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id, poster: null, episodes: { count: 64, aired: 64, next: null, prev: null }, durationMin: 24, genres: ['Драма'], kind: 'ТВ', year: 2009, malId: 5114 }),
  // Поиск каталога: находим только «Стальной алхимик»
  yani: async (path: string) => (decodeURIComponent(path).includes('Стальной') ? [{ anime_id: 10, anime_url: 'fma', title: 'Стальной алхимик', remote_ids: { shikimori_id: 5114, myanimelist_id: 5114 }, genres: [] }] : []),
}));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1, SHIKIMORI_CLIENT_ID: 'cid', SHIKIMORI_CLIENT_SECRET: 'csecret' }) as any;
const exec = { waitUntil() {} } as any;
const T = () => Math.floor(Date.now() / 1000);

async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, redirect: 'manual' }), env(), exec);
  const type = res.headers.get('content-type') || '';
  return { status: res.status, location: res.headers.get('location') || '', data: type.includes('json') ? ((await res.json()) as any) : await res.text() };
}
function user(login: string) {
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'user', ?)").run(login, login, T()).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, T() + 86400);
  return { tok: 'tok-' + login, id };
}

// Подменный Shikimori
let rates: any[] = [];
let tokenCalls: URLSearchParams[] = [];
let revoked = false;
const jsonRes = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
function fakeShikimori() {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input instanceof Request ? input.url : input));
    expect(u.origin).toBe('https://shikimori.io');
    if (u.pathname === '/oauth/token') {
      const p = new URLSearchParams(String(init?.body));
      tokenCalls.push(p);
      if (revoked) return jsonRes({ error: 'invalid_grant' }, 400);
      return jsonRes({ access_token: 'AT-' + tokenCalls.length, refresh_token: 'RT-' + tokenCalls.length, expires_in: 86400 });
    }
    const auth = new Headers(init?.headers).get('authorization');
    if (revoked) return jsonRes({}, 401);
    if (u.pathname === '/api/users/whoami') return auth ? jsonRes({ id: 77, nickname: 'moonrisee' }) : jsonRes({}, 401);
    if (u.pathname === '/api/v2/user_rates') return jsonRes(rates);
    if (u.pathname === '/api/animes') return jsonRes([{ id: 5114, name: 'Fullmetal Alchemist: Brotherhood', russian: 'Стальной алхимик: Братство' }, { id: 999, name: 'Unknown', russian: 'Неизвестное' }]);
    return jsonRes({}, 404);
  });
}

async function link(tok: string) {
  const c = await call('/api/shikimori/connect', { as: tok });
  expect(c.status).toBe(302);
  const auth = new URL(c.location);
  expect(auth.origin + auth.pathname).toBe('https://shikimori.io/oauth/authorize');
  expect(auth.searchParams.get('scope')).toBe('user_rates');
  expect(auth.searchParams.get('redirect_uri')).toBe('https://nya.test/api/shikimori/callback');
  return auth.searchParams.get('state')!;
}

beforeEach(() => { D1 = createD1(); rates = []; tokenCalls = []; revoked = false; fakeShikimori(); });
afterEach(() => vi.unstubAllGlobals());

describe('привязка Shikimori', () => {
  it('state привязан к пользователю и одноразовый; токены хранятся зашифрованными', async () => {
    const a = user('mira'), b = user('other');
    expect((await call('/api/shikimori', { as: a.tok })).data).toEqual({ configured: true, link: null });
    const state = await link(a.tok);
    // Чужой пользователь с тем же state — отказ, и state сгорает
    expect((await call(`/api/shikimori/callback?code=c1&state=${state}`, { as: b.tok })).location).toContain('shiki=expired');
    expect((await call(`/api/shikimori/callback?code=c1&state=${state}`, { as: a.tok })).location).toContain('shiki=expired');
    const s2 = await link(a.tok);
    expect((await call(`/api/shikimori/callback?state=${s2}&error=access_denied`, { as: a.tok })).location).toContain('shiki=denied');
    const s3 = await link(a.tok);
    const ok = await call(`/api/shikimori/callback?code=c1&state=${s3}`, { as: a.tok });
    expect(ok.location).toBe('https://nya.test/settings?shiki=linked#s-data');
    expect(tokenCalls[0].get('grant_type')).toBe('authorization_code');
    expect(tokenCalls[0].get('redirect_uri')).toBe('https://nya.test/api/shikimori/callback');
    const row: any = D1.db.prepare('SELECT * FROM shiki_links WHERE user_id = ?').get(a.id);
    expect(row.nickname).toBe('moonrisee');
    expect(row.access_enc).not.toContain('AT-');
    expect(row.refresh_enc).not.toContain('RT-');
    // Тот же аккаунт Shikimori к другому пользователю не привязать
    const s4 = await link(b.tok);
    expect((await call(`/api/shikimori/callback?code=c2&state=${s4}`, { as: b.tok })).location).toContain('shiki=taken');
  });

  it('переносит список, не трогает более свежие записи Nya и обновляет токен', async () => {
    const a = user('mira');
    await call(`/api/shikimori/callback?code=c1&state=${await link(a.tok)}`, { as: a.tok });
    rates = [
      { target_id: 5114, target_type: 'Anime', status: 'completed', episodes: 64, score: 10, updated_at: new Date((T() - 100) * 1000).toISOString() },
      { target_id: 999, target_type: 'Anime', status: 'watching', episodes: 3, score: 0, updated_at: new Date((T() - 50) * 1000).toISOString() },
    ];
    const s = await call('/api/shikimori/sync', { method: 'POST', as: a.tok, body: {} });
    expect(s.status).toBe(200);
    expect(s.data.link).toMatchObject({ imported: 1, pending: 0, error: null });
    const e: any = D1.db.prepare('SELECT status, episode, score FROM entries WHERE user_id = ? AND anime_id = 10').get(a.id);
    expect(e).toEqual({ status: 'completed', episode: 64, score: 10 });
    expect(D1.db.prepare('SELECT anime_id FROM shiki_map WHERE shiki_anime_id = 999').get()).toEqual({ anime_id: 0 });

    // На Nya поменяли позже — новая, но более старая запись Shikimori не перезаписывает
    D1.db.prepare("UPDATE entries SET status = 'paused', updated_at = ? WHERE user_id = ?").run(T() + 1000, a.id);
    rates[0] = { ...rates[0], status: 'dropped', updated_at: new Date((T() - 10) * 1000).toISOString() };
    // Истёкший токен обновляется через refresh_token
    D1.db.prepare('UPDATE shiki_links SET expires_at = 0, last_sync_at = 0 WHERE user_id = ?').run(a.id);
    await call('/api/shikimori/sync', { method: 'POST', as: a.tok, body: {} });
    expect(tokenCalls.at(-1)!.get('grant_type')).toBe('refresh_token');
    expect(tokenCalls.at(-1)!.get('refresh_token')).toBe('RT-1');
    expect((D1.db.prepare('SELECT status FROM entries WHERE user_id = ? AND anime_id = 10').get(a.id) as any).status).toBe('paused');
  });

  it('отозванный доступ выключает автосинхронизацию; отвязка оставляет трекер', async () => {
    const a = user('mira');
    await call(`/api/shikimori/callback?code=c1&state=${await link(a.tok)}`, { as: a.tok });
    rates = [{ target_id: 5114, target_type: 'Anime', status: 'watching', episodes: 5, score: 0, updated_at: new Date().toISOString() }];
    await call('/api/shikimori/sync', { method: 'POST', as: a.tok, body: {} });
    revoked = true;
    D1.db.prepare('UPDATE shiki_links SET expires_at = 0 WHERE user_id = ?').run(a.id);
    const r = await call('/api/shikimori/sync', { method: 'POST', as: a.tok, body: {} });
    expect(r.status).toBe(401);
    expect((await call('/api/shikimori', { as: a.tok })).data.link).toMatchObject({ auto: false, error: expect.stringContaining('привяжи') });
    expect((await call('/api/shikimori', { method: 'DELETE', as: a.tok })).data.link).toBeNull();
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM entries WHERE user_id = ?').get(a.id)).toEqual({ n: 1 });
  });

  it('без ключей на сервере привязка честно недоступна', async () => {
    const a = user('mira');
    const res = await worker.fetch(new Request('https://nya.test/api/shikimori/connect', { headers: { cookie: 'nya_s=' + a.tok }, redirect: 'manual' }), { DB: D1 } as any, exec);
    expect(res.status).toBe(503);
  });
});
