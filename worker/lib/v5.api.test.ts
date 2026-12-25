import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { parseMal, parseShikimori, parseYummyHistory, parseYummyLists, shikiStatus, yummyNick } from './importRoutes';
import { nextStreak } from './presence';
import { validLinks } from '../../shared/community';
import { inQuiet, readNotifyPrefs } from '../../shared/notices';
import { readUiPrefs } from '../../shared/uiPrefs';

const sched = vi.hoisted(() => ({ items: [] as any[] }));
// Публичный API Yummy Anime: профиль с активностью и списки
const yummyApi = vi.hoisted(() => (path: string): any => {
  const today = Math.floor(Date.now() / 86400000) * 86400;
  if (path === '/users/kitsune' || path === '/users/id77') return { id: 77, nickname: 'kitsune', watches: { history: [{ when: today - 2 * 86400, ep_count: 3, duration: 4200 }, { when: today - 86400, ep_count: 0, duration: 0 }, { when: today, ep_count: 1, duration: 600 }] } };
  if (path === '/users/77/lists') return [
    { anime_id: 3, title: 'Тайтл 3', remote_ids: { myanimelist_id: 1003 }, user: { list: { is_fav: true, list: { href: 'watched' } }, rating: 9 } },
    { anime_id: 4, title: 'Тайтл 4', user: { list: { is_fav: false, list: { href: 'watch_now' } }, rating: 0 } },
    { anime_id: 5, title: 'Тайтл 5', user: { list: { list: { href: 'unknown' } } } },
  ];
  throw new Error('Yummy API 404 на ' + path);
});
vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id, poster: null, episodes: { count: 12, aired: 12, next: null, prev: null }, durationMin: 24, genres: ['Драма'], kind: 'ТВ', year: 2020, malId: 1000 + Number(id) }),
  schedule: async () => sched.items,
  yani: async (path: string) => (path.startsWith('/users/') ? yummyApi(path) : path.startsWith('/search') ? [{ anime_id: 7, anime_url: 'anime-7', title: 'Тайтл 7', year: 2020, poster: { big: '//static.yani.tv/p.webp' }, remote_ids: { myanimelist_id: 5114 }, genres: [] }] : []),
}));
const { default: worker, checkEpisodes } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
const DAY = 86400;

async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  const type = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, data: type.includes('json') ? ((await res.json()) as any) : await res.text() };
}
function user(login: string, age = 30 * DAY) {
  const t = Math.floor(Date.now() / 1000);
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'user', ?)").run(login, login, t - age).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, t + DAY);
  return 'tok-' + login;
}
const profile = (as: string, handle: string, extra: Record<string, unknown> = {}) =>
  call('/api/social/me', { method: 'PUT', as, body: { handle, displayName: handle.toUpperCase(), enabled: true, showStats: true, compareTaste: false, listsAudience: 'all', ...extra } });
const befriend = async (a: string, ha: string, b: string, hb: string) => {
  await call(`/api/social/profiles/${hb}/follow`, { method: 'POST', as: a, body: {} });
  await call(`/api/social/profiles/${ha}/follow`, { method: 'POST', as: b, body: {} });
};

beforeEach(() => { D1 = createD1(); sched.items = []; });

describe('pure helpers', () => {
  it('maps external list formats', () => {
    expect(shikiStatus('on_hold')).toBe('paused');
    expect(shikiStatus('rewatching')).toBe('watching');
    expect(parseShikimori([{ status: 'completed', score: 9, episodes: 64, anime: { id: 5114, name: 'FMA:B', russian: 'Стальной алхимик', episodes: 64 } }, { status: 'weird', anime: { id: 1 } }]))
      .toEqual([{ externalId: 5114, title: 'FMA:B', titleRu: 'Стальной алхимик', status: 'completed', episode: 64, score: 9, total: 64 }]);
    expect(parseMal({ data: [{ node: { id: 20, title: 'Naruto', num_episodes: 220 }, list_status: { status: 'plan_to_watch', score: 0, num_episodes_watched: 0 } }] }))
      .toEqual([{ externalId: 20, title: 'Naruto', titleRu: null, status: 'planned', episode: 0, score: null, total: 220 }]);
  });
  it('counts days in a row on the site', () => {
    expect(nextStreak({ day: null, streak: 0, best: 0 }, '2026-12-19')).toEqual({ streak: 1, best: 1 });
    expect(nextStreak({ day: '2026-12-18', streak: 4, best: 4 }, '2026-12-19')).toEqual({ streak: 5, best: 5 });
    expect(nextStreak({ day: '2026-12-10', streak: 4, best: 9 }, '2026-12-19')).toEqual({ streak: 1, best: 9 });
  });
  it('validates social links and prefs', () => {
    expect(validLinks({ values: { telegram: '@nya_fan', mal: 'kai' }, hidden: ['mal'] })).toEqual({ values: { telegram: 'nya_fan', mal: 'kai' }, hidden: ['mal'] });
    expect(validLinks({ values: { telegram: 'javascript:alert(1)' } })).toBeNull();
    expect(readNotifyPrefs('{"types":{"like":false}}').types).toMatchObject({ like: false, reply: true });
    expect(inQuiet({ on: true, from: 23, to: 8 }, 2)).toBe(true);
    expect(inQuiet({ on: true, from: 23, to: 8 }, 12)).toBe(false);
    expect(readUiPrefs({ theme: 'neon', accent: 'teal' })).toMatchObject({ theme: 'dark', accent: 'teal', profanity: true });
  });
});

describe('news', () => {
  it('publishes, notifies friends, likes, edits and hides after reports', async () => {
    const a = user('alice'), b = user('bob'), c = user('carl'), d = user('dina');
    for (const [t, h] of [[a, 'alice'], [b, 'bob'], [c, 'carl'], [d, 'dina']]) await profile(t, h);
    await befriend(a, 'alice', b, 'bob');
    expect((await call('/api/news', { method: 'POST', as: a, body: { title: 'Ок', body: 'коротко' } })).status).toBe(400);
    const p = await call('/api/news', { method: 'POST', as: a, body: { title: 'Вышел трейлер', body: 'Второй сезон выйдет весной.', animeId: 5 } });
    expect(p.status).toBe(200);
    expect(p.data.post).toMatchObject({ title: 'Вышел трейлер', anime: { url: 'anime-5' }, mine: true });
    const id = p.data.post.id;
    expect((await call('/api/notifications', { as: b })).data.items.map((x: any) => x.kind)).toContain('news');
    expect((await call('/api/news?friends=1', { as: b })).data.items).toHaveLength(1);
    expect((await call('/api/news?friends=1', { as: c })).data.items).toHaveLength(0);
    expect((await call('/api/news', { method: 'POST', as: a, body: { title: 'Ещё одна', body: 'Слишком быстро после первой.' } })).status).toBe(429);
    const like = await call(`/api/news/${id}/like`, { method: 'POST', as: b, body: {} });
    expect(like.data).toEqual({ liked: true, disliked: false, likes: 1, dislikes: 0 });
    expect((await call(`/api/news/${id}/like`, { method: 'POST', as: a, body: {} })).status).toBe(400);
    // Дизлайк переставляет отметку, автору о нём не сообщаем
    expect((await call(`/api/news/${id}/dislike`, { method: 'POST', as: c, body: {} })).data).toEqual({ liked: false, disliked: true, likes: 1, dislikes: 1 });
    expect((await call(`/api/news/${id}/dislike`, { method: 'POST', as: b, body: {} })).data).toEqual({ liked: false, disliked: true, likes: 0, dislikes: 2 });
    expect((await call(`/api/news/${id}`, { as: b })).data.post).toMatchObject({ liked: false, disliked: true, likes: 0, dislikes: 2 });
    expect((await call(`/api/news/${id}/dislike`, { method: 'POST', as: b, body: {} })).data).toEqual({ liked: false, disliked: false, likes: 0, dislikes: 1 });
    // У официальных новостей отметок нет
    D1.db.prepare("UPDATE users SET role = 'admin' WHERE login = 'dina'").run();
    const off = await call('/api/news', { method: 'POST', as: d, body: { kind: 'official', tag: 'feature', title: 'Новая функция', body: 'Описание новой функции сайта.' } });
    expect(off.status).toBe(200);
    expect(off.data.post).toMatchObject({ likes: 0, dislikes: 0 });
    expect((await call(`/api/news/${off.data.post.id}/like`, { method: 'POST', as: b, body: {} })).status).toBe(400);
    expect((await call(`/api/news/${off.data.post.id}/dislike`, { method: 'POST', as: b, body: {} })).status).toBe(400);
    expect((await call(`/api/news/${id}`, { method: 'PUT', as: b, body: { title: 'Чужая', body: 'Не мой текст новости.' } })).status).toBe(404);
    for (const t of [b, c, d]) await call(`/api/news/${id}/report`, { method: 'POST', as: t, body: { reason: 'spam' } });
    expect((await call(`/api/news/${id}`)).status).toBe(404);
    expect((await call('/api/social/profiles/alice/news')).data.items).toHaveLength(0);
  });
});

describe('import, journal and clearing', () => {
  it('matches by MAL id, skips existing, logs and restores', async () => {
    const a = user('alice');
    const m = await call('/api/import/match', { method: 'POST', as: a, body: { items: [{ externalId: 5114, title: 'FMA:B', titleRu: 'Стальной алхимик' }, { externalId: 99999, title: 'Nope' }] } });
    expect(m.data.items[0].anime).toMatchObject({ id: 7, url: 'anime-7' });
    expect(m.data.items[1].anime).toBeNull();
    await call('/api/entries/7', { method: 'PUT', as: a, body: { status: 'watching', episode: 2 } });
    const ap = await call('/api/import/apply', { method: 'POST', as: a, body: { mode: 'skip', entries: [{ animeId: 7, status: 'completed', episode: 12, score: 9 }, { animeId: 8, status: 'planned', episode: 0 }] } });
    expect(ap.data.results.map((r: any) => r.state)).toEqual(['exists', 'imported']);
    const over = await call('/api/import/apply', { method: 'POST', as: a, body: { mode: 'overwrite', entries: [{ animeId: 7, status: 'completed', episode: 12, score: 9 }] } });
    expect(over.data.results[0].state).toBe('updated');
    // История не придумывается при импорте
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM watch_log WHERE anime_id = 8').get()).toMatchObject({ n: 0 });
    expect((await call('/api/entries?status=all', { method: 'DELETE', as: a })).status).toBe(400);
    const cl = await call('/api/entries?status=all&confirm=%D0%A3%D0%94%D0%90%D0%9B%D0%98%D0%A2%D0%AC', { method: 'DELETE', as: a });
    expect(cl.data.removed).toBe(2);
    const j = await call('/api/journal', { as: a });
    const actions = j.data.items.map((x: any) => x.action);
    expect(actions).toEqual(expect.arrayContaining(['add', 'import', 'clear']));
    const cleared = j.data.items.find((x: any) => x.action === 'clear' && x.anime.id === 7);
    expect(cleared.restorable).toBe(true);
    expect((await call(`/api/journal/${cleared.id}/restore`, { method: 'POST', as: a, body: {} })).status).toBe(200);
    expect(D1.db.prepare('SELECT status, score FROM entries WHERE anime_id = 7').get()).toMatchObject({ status: 'completed', score: 9 });
    expect((await call(`/api/journal/${cleared.id}/restore`, { method: 'POST', as: a, body: {} })).status).toBe(400);
  });
  it('exports CSV and MAL XML and deletes history', async () => {
    const a = user('alice');
    await call('/api/entries/3', { method: 'PUT', as: a, body: { status: 'watching', episode: 3, favorite: true } });
    const csv = await call('/api/me/export/list?format=csv', { as: a });
    expect(csv.data).toContain('Тайтл 3');
    expect(csv.data).toContain('да');
    const mal = await call('/api/me/export/list?format=mal', { as: a });
    expect(mal.data).toContain('<series_animedb_id>1003</series_animedb_id>');
    expect(mal.data).toContain('<my_status>Watching</my_status>');
    const h = await call('/api/history', { as: a });
    expect(h.data.items).toHaveLength(3);
    await call('/api/history/' + h.data.items[0].id, { method: 'DELETE', as: a });
    expect((await call('/api/history', { as: a })).data.items).toHaveLength(2);
    await call('/api/history?animeId=3', { method: 'DELETE', as: a });
    expect((await call('/api/history', { as: a })).data.items).toHaveLength(0);
    expect((await call('/api/tracker-not-found', { as: a })).status).toBe(404);
  });
});

describe('Yummy Anime import', () => {
  it('parses lists, activity and profile links', () => {
    expect(yummyNick('https://ru.yummy-ani.me/users/id77?tab=lists')).toBe('id77');
    expect(yummyNick(' @kitsune ')).toBe('kitsune');
    const items = parseYummyLists(yummyApi('/users/77/lists'));
    expect(items).toEqual([
      { externalId: 1003, animeId: 3, title: 'Тайтл 3', titleRu: 'Тайтл 3', status: 'completed', episode: 0, score: 9, total: null, favorite: true },
      { externalId: 4, animeId: 4, title: 'Тайтл 4', titleRu: 'Тайтл 4', status: 'watching', episode: 0, score: null, total: null },
    ]);
    const days = parseYummyHistory(yummyApi('/users/id77').watches.history);
    expect(days.size).toBe(2);
    expect([...days.values()][0]).toEqual({ n: 3, sec: 4200 });
  });
  it('loads lists by nick, imports them directly and merges activity into the calendar', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice');
    const r = await call('/api/import/remote?source=yummy&user=' + encodeURIComponent('https://ru.yummy-ani.me/users/id77'), { as: a });
    expect(r.status).toBe(200);
    expect(r.data.items).toHaveLength(2);
    expect(r.data.yummy).toEqual({ nickname: 'kitsune', activity: { days: 2, episodes: 4, minutes: 80 } });
    expect((await call('/api/import/remote?source=yummy&user=nobody', { as: a })).status).toBe(404);
    // Просмотрено без серий → досмотрены все; избранное переносится
    await call('/api/import/apply', { method: 'POST', as: a, body: { mode: 'skip', entries: [{ animeId: 3, status: 'completed', episode: 0, score: 9, favorite: true }] } });
    expect(D1.db.prepare('SELECT episode, score, favorite_at IS NOT NULL AS fav FROM entries WHERE anime_id = 3').get()).toMatchObject({ episode: 12, score: 9, fav: 1 });
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM watch_log').get()).toMatchObject({ n: 0 });
    // Активность: перенос, повтор заменяет, видна в календаре с пометкой, удаляется
    for (let i = 0; i < 2; i++) expect((await call('/api/import/yummy-activity', { method: 'POST', as: a, body: { user: 'kitsune' } })).data.activity.days).toBe(2);
    expect((await call('/api/import/yummy-activity', { as: a })).data.activity).toEqual({ days: 2, episodes: 4, minutes: 80 });
    const cal = (await call('/api/social/profiles/alice', { as: b })).data.extra.overview.activity;
    const marked = Object.values(cal).filter((d: any) => d.yummy) as any[];
    expect(marked.map((d) => [d.n, d.min]).sort()).toEqual([[1, 10], [3, 70]]);
    expect((await call('/api/import/yummy-activity', { method: 'DELETE', as: a })).data.removed).toBe(2);
    expect(Object.values((await call('/api/social/profiles/alice', { as: b })).data.extra.overview.activity).some((d: any) => d.yummy)).toBe(false);
    expect((await call('/api/import/yummy-activity', { method: 'POST', body: { user: 'kitsune' } })).status).toBe(401);
  });
});

describe('background writes', () => {
  it('online mark is written at most every 150 s, session mark every 30 min', async () => {
    const a = user('alice');
    const t = Math.floor(Date.now() / 1000);
    const seen = () => (D1.db.prepare("SELECT last_seen_at AS s FROM users WHERE login = 'alice'").get() as any).s;
    const sess = () => (D1.db.prepare("SELECT last_seen_at AS s FROM sessions WHERE token = 'tok-alice'").get() as any).s;
    await call('/api/community/counts', { as: a });
    D1.db.prepare("UPDATE users SET last_seen_at = ? WHERE login = 'alice'").run(t - 100);
    D1.db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token = 'tok-alice'").run(t - 1000);
    await call('/api/community/counts', { as: a });
    expect(seen()).toBe(t - 100);
    expect(sess()).toBe(t - 1000);
    D1.db.prepare("UPDATE users SET last_seen_at = ? WHERE login = 'alice'").run(t - 200);
    D1.db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token = 'tok-alice'").run(t - 2000);
    await call('/api/community/counts', { as: a });
    expect(seen()).toBeGreaterThanOrEqual(t);
    expect(sess()).toBeGreaterThanOrEqual(t);
  });
});

describe('admin usage report', () => {
  it('is admin-only and splits media and writes by source', async () => {
    const a = user('alice'), boss = user('boss');
    D1.db.prepare("UPDATE users SET role = 'admin' WHERE login = 'boss'").run();
    expect((await call('/api/admin/usage', { as: a })).status).toBe(403);
    const t = Math.floor(Date.now() / 1000);
    D1.db.prepare("INSERT INTO avatars (user_id, key, mime, data, size, updated_at) VALUES (1, 'k1', 'image/gif', ?, 6, ?)").run('R0lGODlh', t);
    await call('/api/entries/3', { method: 'PUT', as: a, body: { status: 'watching', episode: 2 } });
    const r = await call('/api/admin/usage', { as: boss });
    expect(r.status).toBe(200);
    expect(r.data.media.find((m: any) => m.key === 'avatarsGif')).toMatchObject({ count: 1, bytes: 8 });
    expect(r.data.writes.find((w: any) => w.key === 'watch').rows).toBe(2);
    expect(r.data.users).toMatchObject({ total: 2 });
    expect(r.data.free.rowsWrittenPerDay).toBe(100000);
  });
});

describe('profile additions', () => {
  it('activity: day carries episodes, minutes and titles only while lists are visible', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice');
    await profile(b, 'bob');
    await call('/api/entries/3', { method: 'PUT', as: a, body: { status: 'watching', episode: 2 } });
    const days = (await call('/api/social/profiles/alice', { as: b })).data.extra.overview.activity;
    const [day] = Object.values(days) as any[];
    // Отметка вручную — это серии, но не время просмотра
    expect(day).toMatchObject({ n: 2, min: 0 });
    expect(day.titles[0]).toMatchObject({ title: 'Тайтл 3', n: 2 });
    await profile(a, 'alice', { listsAudience: 'none' });
    const hidden = (await call('/api/social/profiles/alice', { as: b })).data.extra.overview.activity;
    expect((Object.values(hidden)[0] as any).titles).toBeUndefined();
  });
  it('activity: only time really played on the site counts, marks add none', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice');
    await profile(b, 'bob');
    await call('/api/entries/3', { method: 'PUT', as: a, body: { status: 'watching', episode: 100 } });
    // Две серии досмотрены в плеере (20 мин каждая), всего плеер насчитал 45 минут вместе с начатой третьей
    D1.db.prepare("UPDATE watch_log SET kodik_kind = 'played', kodik_seconds = 1200 WHERE anime_id = 3 AND episode IN (1, 2)").run();
    D1.db.prepare("INSERT INTO kodik_watch_time (user_id, session_id, anime_id, episode, track_id, season, source_hash, played_seconds, credited_seconds, updated_at) SELECT DISTINCT user_id, 's', 3, 1, 't', 1, 'h', 2700, 2700, ? FROM watch_log WHERE anime_id = 3").run(Date.now());
    const [day] = Object.values((await call('/api/social/profiles/alice', { as: b })).data.extra.overview.activity) as any[];
    expect(day).toMatchObject({ n: 12, min: 45 });
    // Без записи плеера остаётся время засчитанных серий
    D1.db.prepare('DELETE FROM kodik_watch_time').run();
    const [credited] = Object.values((await call('/api/social/profiles/alice', { as: b })).data.extra.overview.activity) as any[];
    expect(credited.min).toBe(40);
  });
  it('shows links, presence, favorites and public collections', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice', { links: { values: { telegram: 'alice_tg', vk: 'alicevk' }, hidden: ['vk'] } });
    await profile(b, 'bob');
    await call('/api/entries/4', { method: 'PUT', as: a, body: { status: 'completed', episode: 12, score: 10, favorite: true } });
    await call('/api/community/counts', { as: a });
    const p = await call('/api/social/profiles/alice', { as: b });
    expect(p.data.extra.links).toEqual({ telegram: 'alice_tg' });
    expect(p.data.extra.online).toMatchObject({ online: true, streak: 1 });
    expect(p.data.extra.lists.favorites.map((x: any) => x.id)).toEqual([4]);
    expect(p.data.extra.overview.scoreDist[9]).toBe(1);
    expect(p.data.extra.overview.timeByFormat[0]).toMatchObject({ name: 'ТВ-сериалы' });
    await profile(a, 'alice', { showOnline: false });
    expect((await call('/api/social/profiles/alice', { as: b })).data.extra.online).toBeNull();
    const col = await call('/api/collections', { method: 'POST', as: a, body: { name: 'Лучшее', note: '' } });
    const cid = col.data.collection?.id ?? col.data.id;
    expect((await call(`/api/collections/${cid}/view`, { as: b })).status).toBe(404);
    expect((await call('/api/social/profiles/alice/collections', { as: b })).data.items).toHaveLength(0);
    await call(`/api/collections/${cid}`, { method: 'PUT', as: a, body: { isPublic: true } });
    expect((await call(`/api/collections/${cid}/view`, { as: b })).data.collection).toMatchObject({ name: 'Лучшее', owner: { handle: 'alice' } });
    expect((await call('/api/social/profiles/alice/collections', { as: b })).data.items).toHaveLength(1);
  });
  it('respects disabled notification types', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice');
    await profile(b, 'bob');
    D1.db.prepare(`UPDATE users SET notify_prefs = '{"types":{"follow":false}}' WHERE login = 'alice'`).run();
    await call('/api/social/profiles/alice/follow', { method: 'POST', as: b, body: {} });
    expect((await call('/api/notifications', { as: a })).data.items).toHaveLength(0);
    expect((await call('/api/community/counts', { as: a })).data.requests).toBe(1);
  });
  it('stores notification settings and validates them', async () => {
    const a = user('alice');
    expect((await call('/api/me/notify-prefs', { as: a })).data.prefs.types.reply).toBe(true);
    const put = await call('/api/me/notify-prefs', { method: 'PUT', as: a, body: { types: { like: false }, popup: false, browser: true, quiet: { on: true, from: 23, to: 8 } } });
    expect(put.status).toBe(200);
    const got = (await call('/api/me/notify-prefs', { as: a })).data.prefs;
    expect(got).toMatchObject({ popup: false, browser: true, quiet: { on: true, from: 23, to: 8 } });
    expect(got.types.like).toBe(false);
    expect((await call('/api/me/notify-prefs', { method: 'PUT', as: a, body: { quiet: { on: true, from: 99, to: 8 } } })).status).toBe(400);
  });
  it('creates site notices about new episodes without Telegram', async () => {
    const a = user('alice');
    const uid = (D1.db.prepare("SELECT id FROM users WHERE login = 'alice'").get() as any).id;
    const t = Math.floor(Date.now() / 1000);
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, url, title, status, episode, updated_at) VALUES (?, 7, 'anime-7', 'Тайтл 7', 'watching', 3, ?)").run(uid, t);
    sched.items = [{ id: 7, episode: 5, title: 'Тайтл 7', url: 'anime-7', poster: null, at: t + DAY }];
    await checkEpisodes(env()); // первый проход только запоминает
    expect((await call('/api/notifications', { as: a })).data.items).toHaveLength(0);
    sched.items = [{ id: 7, episode: 6, title: 'Тайтл 7', url: 'anime-7', poster: null, at: t + DAY }];
    await checkEpisodes(env());
    await checkEpisodes(env());
    const items = (await call('/api/notifications', { as: a })).data.items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'episode', data: { episode: 5 }, anime: { url: 'anime-7' } });
  });
  it('announces new achievement levels once', async () => {
    const a = user('alice');
    const uid = (D1.db.prepare("SELECT id FROM users WHERE login = 'alice'").get() as any).id;
    await call('/api/community/counts', { as: a }); // запоминает исходное состояние
    expect((await call('/api/notifications', { as: a })).data.items).toHaveLength(0);
    const t = Math.floor(Date.now() / 1000);
    for (let i = 1; i <= 12; i++) D1.db.prepare("INSERT INTO entries (user_id, anime_id, url, title, status, episode, episodes_total, duration_min, kind, completed_at, updated_at) VALUES (?, ?, ?, ?, 'completed', 12, 12, 24, 'tv', ?, ?)").run(uid, 100 + i, 'a' + i, 'Т' + i, t, t);
    D1.db.prepare('UPDATE users SET ach_checked_at = 0 WHERE id = ?').run(uid);
    await call('/api/community/counts', { as: a });
    const items = (await call('/api/notifications', { as: a })).data.items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((n: any) => n.kind === 'achievement' && n.data.achievement.title)).toBe(true);
    D1.db.prepare('UPDATE users SET ach_checked_at = 0 WHERE id = ?').run(uid);
    await call('/api/community/counts', { as: a });
    expect((await call('/api/notifications', { as: a })).data.items).toHaveLength(items.length);
  });
});

describe('appearance and hidden content', () => {
  it('publishes and installs designs', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice');
    const pub = await call('/api/designs', { method: 'POST', as: a, body: { name: 'Ночная мята', data: { theme: 'oled', accent: 'teal', backdrop: 'night', font: 'lg', compact: true, evil: '<script>' } } });
    expect(pub.status).toBe(200);
    const list = (await call('/api/designs', { as: b })).data.items;
    expect(list[0]).toMatchObject({ name: 'Ночная мята', installs: 0, mine: false, author: { handle: 'alice' }, data: { theme: 'oled', accent: 'teal' } });
    expect(list[0].data.evil).toBeUndefined();
    expect((await call(`/api/designs/${pub.data.id}/install`, { method: 'POST', as: b })).data.data.backdrop).toBe('night');
    await call(`/api/designs/${pub.data.id}/install`, { method: 'POST', as: b });
    expect((await call('/api/designs', { as: b })).data.items[0].installs).toBe(1);
    expect((await call(`/api/designs/${pub.data.id}`, { method: 'DELETE', as: b })).status).toBe(403);
    expect((await call(`/api/designs/${pub.data.id}`, { method: 'DELETE', as: a })).status).toBe(200);
    expect((await call('/api/designs', { as: b })).data.items).toHaveLength(0);
  });
  it('collects hidden titles and restores them', async () => {
    const a = user('alice');
    await call('/api/dismissed', { method: 'POST', as: a, body: { animeId: 5, kind: 'rec', title: 'Пятый' } });
    await call('/api/rec-feedback', { method: 'POST', as: a, body: { animeId: 9, otherId: 3, title: 'Девятый' } });
    await call('/api/rec-feedback', { method: 'POST', as: a, body: { animeId: 11, title: 'Одиннадцатый' } });
    const items = (await call('/api/me/hidden', { as: a })).data.items;
    expect(items.map((i: any) => [i.kind, i.animeId]).sort()).toEqual([['rec', 11], ['rec', 5], ['similar', 9]]);
    await call('/api/rec-feedback/9/3', { method: 'DELETE', as: a });
    await call('/api/dismissed/rec/5', { method: 'DELETE', as: a });
    expect((await call('/api/me/hidden', { as: a })).data.items).toHaveLength(1);
  });
});

