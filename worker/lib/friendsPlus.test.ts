import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { cleanTierList } from '../../shared/communityPlus';
import { parseRoles } from './friendsPlus';

const NOW = Math.floor(Date.now() / 1000);
const card = (id: number) => ({ id, url: 'a-' + id, title: 'Тайтл ' + id, poster: 'https://static.yani.tv/p.webp', year: 2026, kind: 'ТВ', kindAlias: 'tv', status: null, statusAlias: 'released', rating: null, genres: [], durationMin: 24, shikimoriId: 7000 + id, malId: 7000 + id, episodes: { count: 12, aired: 12, next: null, prev: null } });
vi.mock('./yani', async (orig) => ({ ...(await orig<typeof import('./yani')>()), getAnime: async (id: string | number) => card(Number(id)), schedule: async () => [] }));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'), headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  return { status: res.status, data: await res.json().catch(() => null) as any };
}
function user(login: string) {
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'user', ?)").run(login, login, NOW - 10 * 86400).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, NOW + 86400);
  D1.db.prepare("INSERT INTO social_profiles (user_id, handle, display_name, enabled, show_stats, lists_audience, updated_at) VALUES (?, ?, ?, 1, 0, 'all', ?)").run(id, login, login.toUpperCase(), NOW);
  return id;
}
const follow = (a: number, b: number) => D1.db.prepare('INSERT INTO social_follows (follower_id, target_id, created_at) VALUES (?, ?, ?)').run(a, b, NOW);

beforeEach(() => { D1 = createD1(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('советы друзей', () => {
  it('только взаимным друзьям, без повторов, с уведомлением; «В планы» добавляет в список', async () => {
    const a = user('reca'), b = user('recb'), c = user('recc');
    follow(a, b); follow(b, a); follow(a, c);
    expect((await call('/api/recs', { as: 'tok-reca', body: { handle: 'recc', animeId: 5 } })).status).toBe(403);
    const ok = await call('/api/recs', { as: 'tok-reca', body: { handle: 'recb', animeId: 5, note: 'Очень красиво' } });
    expect(ok.status).toBe(200);
    expect((await call('/api/recs', { as: 'tok-reca', body: { handle: 'recb', animeId: 5 } })).status).toBe(409);
    const n = D1.db.prepare("SELECT kind, data FROM notices WHERE user_id = ?").get(b) as any;
    expect(n.kind).toBe('rec');
    expect(JSON.parse(n.data).note).toBe('Очень красиво');

    const list = await call('/api/recs', { as: 'tok-recb' });
    expect(list.data.items).toHaveLength(1);
    expect(list.data.items[0]).toMatchObject({ note: 'Очень красиво', anime: { id: 5 }, from: { handle: 'reca' } });
    // Другой не видит чужой совет и не может им распорядиться.
    expect((await call('/api/recs/' + list.data.items[0].id, { as: 'tok-recc', body: { action: 'plan' } })).status).toBe(404);
    expect((await call('/api/recs/' + list.data.items[0].id, { as: 'tok-recb', body: { action: 'plan' } })).status).toBe(200);
    expect((D1.db.prepare('SELECT status FROM entries WHERE user_id = ? AND anime_id = 5').get(b) as any).status).toBe('planned');
    expect((await call('/api/recs', { as: 'tok-recb' })).data.items).toHaveLength(0);
  });
  it('скрывает тайтлы, которые уже в списке, и советы заблокированных', async () => {
    const a = user('rcx'), b = user('rcy');
    follow(a, b); follow(b, a);
    await call('/api/recs', { as: 'tok-rcx', body: { handle: 'rcy', animeId: 7 } });
    await call('/api/recs', { as: 'tok-rcx', body: { handle: 'rcy', animeId: 8 } });
    expect((await call('/api/entries/7', { method: 'PUT', as: 'tok-rcy', body: { status: 'watching' } })).status).toBe(200);
    expect((await call('/api/recs', { as: 'tok-rcy' })).data.items.map((x: any) => x.anime.id)).toEqual([8]);
    D1.db.prepare("INSERT INTO social_blocks (blocker_id, target_id, block_key, handle_at_block, name_at_block) VALUES (?, ?, 'k', 'rcx', 'RCX')").run(b, a);
    expect((await call('/api/recs', { as: 'tok-rcy' })).data.items).toHaveLength(0);
  });
});

describe('персонажи для тир-листов', () => {
  it('parseRoles: только персонажи с картинкой Shikimori, главные первыми, без повторов', () => {
    const items = parseRoles([
      { roles: ['Supporting'], character: { id: 2, name: 'B', russian: 'Б', image: { original: '/system/characters/original/2.jpg?123' } } },
      { roles: ['Main'], character: { id: 1, name: 'A', russian: '', image: { original: '/system/characters/original/1.png' } } },
      { roles: ['Main'], character: { id: 1, name: 'A', image: { original: '/system/characters/original/1.png' } } },
      { roles: ['Main'], character: { id: 3, name: 'C', image: { original: '/assets/globals/missing_original.jpg' } } },
      { roles: ['Main'], person: { id: 9 } },
    ], 'a-1');
    expect(items.map((x) => [x.id, x.title, x.main])).toEqual([[1, 'A', true], [2, 'Б', false]]);
    expect(items[0].poster).toBe('https://shikimori.io/system/characters/original/1.png');
  });
  it('маршрут отдаёт список и требует вход', async () => {
    user('chr');
    expect((await call('/api/anime/3/characters')).status).toBe(401);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{ roles: ['Main'], character: { id: 11, name: 'X', image: { original: '/system/characters/original/11.jpg' } } }]), { headers: { 'content-type': 'application/json' } })));
    const r = await call('/api/anime/3/characters', { as: 'tok-chr' });
    expect(r.status).toBe(200);
    expect(r.data.items[0]).toMatchObject({ id: 11, url: 'a-3' });
  });
  it('cleanTierList принимает тир-лист персонажей с картинками Shikimori и отбрасывает чужие адреса', () => {
    const t = cleanTierList({ kind: 'characters', tiers: [{ label: 'S', color: '#ff5a6e', items: [
      { id: 11, url: 'a-3', title: 'X', poster: 'https://shikimori.io/system/characters/original/11.jpg' },
      { id: 12, url: 'a-3', title: 'Y', poster: 'https://evil.example/x.jpg' },
    ] }] });
    expect(t?.kind).toBe('characters');
    expect(t?.tiers[0].items[0].poster).toBe('https://shikimori.io/system/characters/original/11.jpg');
    expect(t?.tiers[0].items[1]?.poster ?? null).toBeNull();
  });
});
