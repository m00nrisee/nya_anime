import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { raceProgress, viewerType, tasteOverlap, weekOf, weekEnds } from '../../shared/fun';

const NOW = Math.floor(Date.now() / 1000);
const card = (id: number) => ({ id, url: 'a-' + id, title: 'Тайтл ' + id, poster: 'https://static.yani.tv/p.webp', year: 2026, kind: 'ТВ', kindAlias: 'tv', status: null, rating: 8.5, genres: ['Драма', 'Экшен'], durationMin: 24, studios: ['Madhouse'], statusAlias: id === 9 ? 'ongoing' : 'released', shikimoriId: 7000 + id, malId: 7000 + id, episodes: { count: 12, aired: 12, next: null, prev: null } });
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
const tok = (l: string) => 'tok-' + l;
const watch = (u: number, anime: number, ep: number, sec: number, atMs: number, s = 's' + Math.random()) =>
  D1.db.prepare("INSERT INTO kodik_watch_time (user_id, session_id, anime_id, episode, track_id, season, source_hash, played_seconds, credited_seconds, updated_at) VALUES (?, ?, ?, ?, 't', 1, 'h', ?, ?, ?)").run(u, s, anime, ep, sec, sec, atMs);

describe('расчёты', () => {
  it('гонка: пересмотр серии не даёт форы, финиш на 90%', () => {
    const r = raceProgress([{ episode: 1, played: 1440, at: 1 }, { episode: 1, played: 1440, at: 2 }, { episode: 2, played: 1200, at: 3 }], 1440, 2880);
    expect(r.sec).toBe(2640);
    expect(r.reachedAt).toBe(3);
    expect(raceProgress([{ episode: 1, played: 1440, at: 1 }], 1440, 2880).reachedAt).toBeNull();
  });
  it('тип зрителя и сходство вкусов', () => {
    expect(viewerType([{ score: 9, site: 8 }]).type).toBe('mystery');
    expect(viewerType(Array(5).fill({ score: 10, site: 8 })).type).toBe('fan');
    expect(viewerType(Array(5).fill({ score: 6, site: 8 })).type).toBe('critic');
    expect(viewerType(Array(5).fill({ score: 8, site: 8.2 })).type).toBe('mainstream');
    expect(tasteOverlap([0.5, 0.5], [0.5, 0.5])).toBe(100);
    const t = 1_800_000_000; expect(weekEnds(weekOf(t))).toBeGreaterThan(t);
  });
});

describe('капсула, ставка, кладбище', () => {
  it('капсула запечатана до «Просмотрено», потом открыта с уведомлением', async () => {
    user('cap');
    await call('/api/entries/5', { method: 'PUT', as: tok('cap'), body: { status: 'watching', episode: 3 } });
    expect((await call('/api/anime/5/capsules', { as: tok('cap'), body: { body: 'Думаю, злодей — брат героя' } })).status).toBe(200);
    let p = (await call('/api/anime/5/capsules', { as: tok('cap') })).data;
    expect(p.items[0]).toMatchObject({ episode: 3, body: null, openedAt: null });
    await call('/api/entries/5', { method: 'PUT', as: tok('cap'), body: { status: 'completed' } });
    p = (await call('/api/anime/5/capsules', { as: tok('cap') })).data;
    expect(p.items[0].body).toBe('Думаю, злодей — брат героя');
    expect(p.canWrite).toBe(false);
    expect((D1.db.prepare("SELECT kind FROM notices WHERE kind = 'capsule'").get() as any)?.kind).toBe('capsule');
    expect((await call('/api/anime/5/capsules', { as: tok('cap'), body: { body: 'поздно' } })).status).toBe(409);
  });

  it('ставка: меняется до оценки, после — закрыта; «кто ты» считает промах', async () => {
    user('bet');
    expect((await call('/api/anime/5/bet', { method: 'PUT', as: tok('bet'), body: { guess: 8 } })).data.guess).toBe(8);
    expect((await call('/api/anime/5/bet', { method: 'PUT', as: tok('bet'), body: { guess: 11 } })).status).toBe(400);
    await call('/api/entries/5', { method: 'PUT', as: tok('bet'), body: { status: 'completed', score: 6 } });
    expect((await call('/api/anime/5/bet', { method: 'PUT', as: tok('bet'), body: { guess: 6 } })).status).toBe(409);
    const v = (await call('/api/social/profiles/bet/viewer', { as: tok('bet') })).data;
    expect(v.type).toBe('mystery');
    expect(v.bets).toMatchObject({ total: 1, exact: 0, avgMiss: 2, tendency: 'over' });
  });

  it('кладбище: эпитафия только у брошенных; паспорт по студиям', async () => {
    user('grave');
    await call('/api/entries/5', { method: 'PUT', as: tok('grave'), body: { status: 'dropped', episode: 4 } });
    expect((await call('/api/cemetery/5', { method: 'PUT', as: tok('grave'), body: { epitaph: 'Не дожил до 5-й серии' } })).data.epitaph).toBe('Не дожил до 5-й серии');
    expect((await call('/api/cemetery/6', { method: 'PUT', as: tok('grave'), body: { epitaph: 'x' } })).status).toBe(404);
    expect((await call('/api/cemetery', { as: tok('grave') })).data.items[0]).toMatchObject({ id: 5, epitaph: 'Не дожил до 5-й серии', episode: 4 });
    await call('/api/entries/7', { method: 'PUT', as: tok('grave'), body: { status: 'completed' } });
    const pass = (await call('/api/social/profiles/grave/passport', { as: tok('grave') })).data;
    expect(pass.studios).toEqual([{ name: 'Madhouse', count: 1 }]);
    expect(pass.decades).toEqual([{ decade: 2020, count: 1 }]);
  });
});

describe('гонка по времени просмотра', () => {
  it('вызов → принятие → победа того, кто первым набрал 90% времени', async () => {
    const a = user('raa'), b = user('rbb'), c = user('rcc');
    follow(a, b); follow(b, a); follow(a, c);
    expect((await call('/api/races', { as: tok('raa'), body: { handle: 'rcc', animeId: 5 } })).status).toBe(403);
    const r = await call('/api/races', { as: tok('raa'), body: { handle: 'rbb', animeId: 5 } });
    expect(r.status).toBe(200);
    expect((await call('/api/races', { as: tok('raa'), body: { handle: 'rbb', animeId: 5 } })).status).toBe(409);
    expect((await call(`/api/races/${r.data.id}/accept`, { as: tok('raa'), body: {} })).status).toBe(409);
    expect((await call(`/api/races/${r.data.id}/accept`, { as: tok('rbb'), body: {} })).status).toBe(200);
    const start = (D1.db.prepare('SELECT started_at FROM title_races').get() as any).started_at * 1000;
    watch(a, 5, 1, 9999, start - 5000); // до старта — не считается
    for (let e = 1; e <= 11; e++) watch(b, 5, e, 1440, start + e * 1000);
    for (let e = 1; e <= 6; e++) watch(a, 5, e, 1440, start + e * 1000);
    const list = (await call('/api/races', { as: tok('raa') })).data.items;
    expect(list[0]).toMatchObject({ state: 'done', won: false, me: { pct: 50 }, rival: { handle: 'rbb' } });
    expect((D1.db.prepare("SELECT COUNT(*) AS n FROM notices WHERE kind = 'race'").get() as any).n).toBe(4);
  });
});

describe('секреты и поздравление', () => {
  it('секрет открывается и попадает в окно-поздравление один раз', async () => {
    const a = user('sec');
    expect((await call('/api/achievements/fresh', { as: tok('sec') })).data.items).toEqual([]);
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, title, url, year, updated_at) VALUES (?, 77, 'completed', 1, 'Старое', 'old', 1975, ?)").run(a, NOW);
    const { checkSecrets } = await import('./fun');
    await checkSecrets(env(), a);
    await checkSecrets(env(), a);
    const f = (await call('/api/achievements/fresh', { as: tok('sec') })).data.items;
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ title: 'Археолог', secret: true });
    await call('/api/achievements/fresh', { as: tok('sec'), body: { upTo: f[0].id } });
    expect((await call('/api/achievements/fresh', { as: tok('sec') })).data.items).toEqual([]);
    const s = (await call('/api/social/profiles/sec/secrets')).data;
    expect(s.unlocked).toBe(1);
    expect(s.items.find((x: any) => x.unlocked)).toMatchObject({ title: 'Археолог', text: 'Открыто. Условие знает только владелец' });
    expect((await call('/api/social/profiles/sec/secrets', { as: tok('sec') })).data.items.find((x: any) => x.unlocked).text).not.toContain('владелец');
    expect(s.items.filter((x: any) => !x.unlocked).every((x: any) => x.title === '???')).toBe(true);
  });
});

describe('персонажи', () => {
  it('любимый и персонаж недели — только персонажи тайтла, неделя — только онгоинги', async () => {
    user('chr');
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify([{ roles: ['Main'], character: { id: 41, name: 'Gon', russian: 'Гон', image: { original: '/system/characters/original/41.jpg' } } }])));
    expect((await call('/api/anime/5/fav-char', { method: 'PUT', as: tok('chr'), body: { charId: 99 } })).status).toBe(400);
    expect((await call('/api/anime/5/fav-char', { method: 'PUT', as: tok('chr'), body: { charId: 41 } })).status).toBe(200);
    expect((await call('/api/anime/5/fav-chars', { as: tok('chr') })).data).toMatchObject({ mine: 41, top: [{ charId: 41, name: 'Гон', votes: 1 }] });
    expect((await call('/api/charweek/vote', { as: tok('chr'), body: { animeId: 5, charId: 41 } })).status).toBe(400);
    expect((await call('/api/charweek/vote', { as: tok('chr'), body: { animeId: 9, charId: 41 } })).status).toBe(200);
    expect((await call('/api/charweek', { as: tok('chr') })).data).toMatchObject({ total: 1, mine: { animeId: 9, charId: 41 }, top: [{ name: 'Гон', votes: 1 }] });
  });
});
