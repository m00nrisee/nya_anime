import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { readCard } from '../../shared/profileCard';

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
  D1.db.prepare("INSERT INTO social_profiles (user_id, handle, display_name, enabled, show_stats, lists_audience, bio, banner, updated_at) VALUES (?, ?, ?, 1, 1, 'all', 'Люблю меха', '/api/banners/x', ?)").run(id, login, login.toUpperCase(), NOW);
  return id;
}
const follow = (a: number, b: number) => D1.db.prepare('INSERT INTO social_follows (follower_id, target_id, created_at) VALUES (?, ?, ?)').run(a, b, NOW);

beforeEach(() => { D1 = createD1(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('мини-профиль', () => {
  it('настройки: разбор отбрасывает лишнее, не больше трёх', () => {
    expect(readCard('{"stats":["hours","x","hours","level","friends","comments"],"badges":["nope"],"bio":false,"accent":"#000"}')).toEqual({ stats: ['hours', 'level', 'friends'], badges: [], bio: false, watching: true, accent: null });
    expect(readCard('мусор').stats).toEqual(['completed', 'hours', 'level']);
  });

  it('карточка: выбранные числа, «смотрит», баннер; владельцу — варианты; блокировка скрывает', async () => {
    const a = user('carda'), b = user('cardb');
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, title, url, updated_at) VALUES (?, 5, 'watching', 4, 'Тайтл 5', 'a-5', ?)").run(a, NOW);
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, title, url, updated_at) VALUES (?, 6, 'completed', 12, 'Тайтл 6', 'a-6', ?)").run(a, NOW);
    follow(a, b); follow(b, a);
    const saved = await call('/api/social/me/card', { method: 'PUT', as: 'tok-carda', body: { stats: ['completed', 'friends'], bio: false, accent: '#4cc9f0' } });
    expect(saved.status).toBe(200);
    const c = (await call('/api/social/card/carda', { as: 'tok-cardb' })).data;
    expect(c.stats).toEqual([{ id: 'completed', label: 'Просмотрено', value: 1 }, { id: 'friends', label: 'Друзей', value: 1 }]);
    expect(c).toMatchObject({ bio: null, accent: '#4cc9f0', banner: '/api/banners/x', watching: { title: 'Тайтл 5', episode: 4 }, viewer: { own: false, mutual: true } });
    expect(c.options).toBeUndefined();
    const own = (await call('/api/social/card/carda', { as: 'tok-carda' })).data;
    expect(own.options.values.episodes).toBe(16);
    expect(own.options.bio).toBe('Люблю меха');
    // Статистика закрыта — чисел и значков нет
    D1.db.prepare('UPDATE social_profiles SET show_stats = 0 WHERE user_id = ?').run(a);
    const closed = (await call('/api/social/card/carda')).data;
    expect(closed.stats).toEqual([]);
    expect(closed.badges).toEqual([]);
    expect(closed.level).toBeNull();
    D1.db.prepare("INSERT INTO social_blocks (blocker_id, target_id, block_key, handle_at_block, name_at_block) VALUES (?, ?, 'k1', 'cardb', 'CARDB')").run(a, b);
    expect((await call('/api/social/card/carda', { as: 'tok-cardb' })).status).toBe(404);
    expect((await call('/api/social/card/nobody')).status).toBe(404);
  });

  it('друзья приходят с баннером', async () => {
    const a = user('frda'), b = user('frdb');
    follow(a, b); follow(b, a);
    expect((await call('/api/friends', { as: 'tok-frda' })).data.friends[0].banner).toBe('/api/banners/x');
    expect((await call('/api/social/profiles/frda/friends')).data.items[0].banner).toBe('/api/banners/x');
  });
});
