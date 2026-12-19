import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import franchises from '../data/franchises.json';

const NOW = Math.floor(Date.now() / 1000);
const card = (id: number, year: number, seasonNo: number) => ({ id, url: 'a-' + id, title: 'Тайтл ' + id, poster: null, year, kind: 'ТВ', kindAlias: 'tv', status: null, statusAlias: 'ongoing', rating: null, genres: [], episodes: null, seasonNo });
vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  catalog: async (p: URLSearchParams) => (p.get('offset') === '0' ? [card(1, Number(p.get('from_year')), 4), card(2, Number(p.get('from_year')), 4), card(3, Number(p.get('from_year')), 1)] : []),
  getAnime: async (id: string | number) => ({ ...card(Number(id), 2026, 4), statusAlias: 'released', episodes: { count: 12, aired: 12, next: null, prev: null }, durationMin: 24 }),
}));
const { default: worker } = await import('../index');
const { seasonOf, shiftSeason, tastePercent } = await import('./discover');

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
function user(login: string, profile: Partial<{ compare: number; audience: string; hidden: string[] }> | null = {}) {
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'user', ?)").run(login, login, NOW).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, NOW + 86400);
  if (profile) D1.db.prepare('INSERT INTO social_profiles (user_id, handle, display_name, enabled, compare_taste, lists_audience, list_prefs, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?)')
    .run(id, login, login.toUpperCase(), profile.compare ?? 0, profile.audience ?? 'all', JSON.stringify({ hidden: profile.hidden ?? [] }), NOW);
  return { id, tok: 'tok-' + login };
}
const follow = (a: number, b: number) => D1.db.prepare('INSERT INTO social_follows (follower_id, target_id, created_at) VALUES (?, ?, ?)').run(a, b, NOW);
function entry(uid: number, animeId: number, status: string, score: number | null = null) {
  D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, score, title, url, genres, updated_at) VALUES (?, ?, ?, 3, ?, ?, ?, '[]', ?)").run(uid, animeId, status, score, 'Тайтл ' + animeId, 'a-' + animeId, NOW);
}
beforeEach(() => { D1 = createD1(); });

describe('знакомство', () => {
  it('сезоны и процент вкуса', () => {
    expect(seasonOf(Date.UTC(2026, 11, 19) / 1000)).toEqual({ year: 2026, season: 4 });
    expect(seasonOf(Date.UTC(2027, 0, 5) / 1000)).toEqual({ year: 2027, season: 1 });
    expect(shiftSeason(2026, 4, 1)).toEqual({ year: 2027, season: 1 });
    expect(shiftSeason(2027, 1, -1)).toEqual({ year: 2026, season: 4 });
    expect(tastePercent(0)).toBe(100);
    expect(tastePercent(1.2)).toBe(90);
    expect(tastePercent(9)).toBe(0);
  });
  it('гид по сезону: только тайтлы сезона, голоса и сортировка', async () => {
    const a = user('alice', null), b = user('bob', null);
    const y = seasonOf(NOW).year;
    const key = `${y}-4`;
    expect((await call(`/api/season?y=${y}&s=4`)).data.items.map((i: any) => i.id)).toEqual([1, 2]);
    expect((await call('/api/season/vote', { method: 'PUT', as: a.tok, body: { animeId: 2, season: key, on: true } })).status).toBe(y === 2026 ? 200 : 404);
    if (y !== 2026) return; // карточка-заглушка — 2026 года
    await call('/api/season/vote', { method: 'PUT', as: b.tok, body: { animeId: 2, season: key, on: true } });
    const r = (await call(`/api/season?y=${y}&s=4`, { as: a.tok })).data;
    expect(r.items[0]).toMatchObject({ id: 2, votes: 2, voted: true });
    expect(r.label).toBe('Осень ' + y);
    await call('/api/season/vote', { method: 'PUT', as: a.tok, body: { animeId: 2, season: key, on: false } });
    expect((await call(`/api/season?y=${y}&s=4`)).data.items[0]).toMatchObject({ id: 2, votes: 1 });
    expect((await call('/api/season?y=1800&s=1')).status).toBe(400);
    expect((await call('/api/season/vote', { method: 'PUT', body: { animeId: 2, season: key, on: true } })).status).toBe(401);
  });
  it('время франшизы', async () => {
    const f = (franchises as any[]).find((x) => x.parts.length >= 2);
    const r = (await call('/api/franchises/' + encodeURIComponent(f.key) + '/time')).data;
    expect(r.parts).toHaveLength(Math.min(80, f.parts.length));
    expect(r.parts[0]).toMatchObject({ episodes: 12, minutes: 24 });
    expect((await call('/api/franchises/net/time')).status).toBe(404);
  });
  it('«друзья смотрят»: только взаимные, открытые списки, без скрытых статусов и блокировок', async () => {
    const me = user('me'), fr = user('fr'), half = user('half'), closed = user('closed', { audience: 'none' }), hid = user('hid', { hidden: ['watching'] });
    for (const x of [fr, closed, hid]) { follow(me.id, x.id); follow(x.id, me.id); }
    follow(me.id, half.id);
    for (const x of [fr, half, closed, hid]) {
      entry(x.id, 7, 'watching');
      D1.db.prepare('INSERT INTO watch_log (user_id, anime_id, episode, minutes, at, filler_skipped) VALUES (?, 7, 3, 24, ?, 0)').run(x.id, NOW - 3600);
    }
    const r = (await call('/api/social/friends-watching', { as: me.tok })).data;
    expect(r.items.map((i: any) => i.friend.handle)).toEqual(['fr']);
    expect(r.items[0]).toMatchObject({ anime: { id: 7 }, episode: 3 });
    D1.db.prepare("INSERT INTO social_blocks (blocker_id, target_id, block_key, handle_at_block, name_at_block) VALUES (?, ?, 'k1', 'me', 'ME')").run(fr.id, me.id);
    expect((await call('/api/social/friends-watching', { as: me.tok })).data.items).toEqual([]);
  });
  it('похожий вкус: только согласившиеся, от 10 общих оценок, процент округлён', async () => {
    const me = user('me', { compare: 1 }), twin = user('twin', { compare: 1 }), shy = user('shy', { compare: 0 }), few = user('few', { compare: 1 }), off = user('off');
    for (let i = 1; i <= 12; i++) { entry(me.id, i, 'completed', 8); entry(twin.id, i, 'completed', i % 2 ? 8 : 7); entry(shy.id, i, 'completed', 8); }
    for (let i = 1; i <= 5; i++) entry(few.id, i, 'completed', 8);
    const r = (await call('/api/social/taste-matches', { as: me.tok })).data;
    expect(r.items).toEqual([{ handle: 'twin', displayName: 'TWIN', avatar: null, badge: null, percent: 90, shared: '10–19' }]);
    expect((await call('/api/social/taste-matches', { as: off.tok })).status).toBe(403);
  });
});
