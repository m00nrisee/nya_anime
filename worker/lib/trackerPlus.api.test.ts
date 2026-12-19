import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';

const NOW = Math.floor(Date.now() / 1000);
vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id, poster: null, episodes: { count: 12, aired: 12, next: null, prev: null }, durationMin: 24, genres: [], kind: 'ТВ', year: 2020 }),
  schedule: async () => [{ id: 2, url: 'anime-2', title: 'Онгоинг', poster: null, total: 12, next: NOW + 2 * 86400, episode: 9 }],
}));
const { default: worker } = await import('../index');
const { buildIcs, staleReminders } = await import('./trackerPlus');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* .ics */ }
  return { status: res.status, data, type: res.headers.get('content-type') };
}
function user(login: string, prefs: object = {}) {
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at, ui_prefs) VALUES (?, ?, 'x', 'x', 'user', ?, ?)").run(login, login, NOW, JSON.stringify(prefs)).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, NOW + 86400);
  return { id, tok: 'tok-' + login };
}
function entry(uid: number, animeId: number, status: string, episode: number, o: { total?: number; aired?: number; updated?: number } = {}) {
  D1.db.prepare('INSERT INTO entries (user_id, anime_id, status, episode, title, url, episodes_total, episodes_aired, duration_min, genres, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 24, \'[]\', ?)')
    .run(uid, animeId, status, episode, 'Тайтл ' + animeId, 'anime-' + animeId, o.total ?? 12, o.aired ?? o.total ?? 12, o.updated ?? NOW);
}
beforeEach(() => { D1 = createD1(); });

describe('трекер+', () => {
  it('план: темп, прогноз, догнать онгоинг, заброшенные', async () => {
    const { id, tok } = user('neko');
    for (let i = 0; i < 28; i++) D1.db.prepare('INSERT INTO watch_log (user_id, anime_id, episode, minutes, at, filler_skipped) VALUES (?, 1, ?, 24, ?, 0)').run(id, i + 1, NOW - i * 3600);
    entry(id, 1, 'watching', 2);
    entry(id, 2, 'watching', 1, { aired: 8 });
    entry(id, 3, 'paused', 4, { updated: NOW - 40 * 86400 });
    const r = (await call('/api/tracker/plan', { as: tok })).data;
    expect(r.pace.perDay).toBe(2);
    const t1 = r.watching.find((w: any) => w.animeId === 1);
    expect(t1.left).toBe(10);
    expect(t1.forecastAt).toBe(r.now + 5 * 86400);
    const t2 = r.watching.find((w: any) => w.animeId === 2);
    expect(t2.catchUp.behind).toBe(7);
    expect(t2.nextAt).toBe(NOW + 2 * 86400);
    expect(r.stale.map((s: any) => s.animeId)).toEqual([3]);
    await call('/api/dismissed', { method: 'POST', as: tok, body: { kind: 'stale', animeId: 3 } });
    expect((await call('/api/tracker/plan', { as: tok })).data.stale).toEqual([]);
    expect((await call('/api/tracker/plan')).status).toBe(401);
  });
  it('очередь марафона: добавить, порядок, время, удалить', async () => {
    const { id, tok } = user('neko');
    entry(id, 1, 'planned', 0);
    entry(id, 2, 'watching', 6);
    entry(id, 3, 'completed', 12);
    expect((await call('/api/queue/3', { method: 'POST', as: tok })).status).toBe(400);
    expect((await call('/api/queue/9', { method: 'POST', as: tok })).status).toBe(404);
    await call('/api/queue/1', { method: 'POST', as: tok });
    const q = (await call('/api/queue/2', { method: 'POST', as: tok })).data;
    expect(q.items.map((i: any) => i.animeId)).toEqual([1, 2]);
    expect(q.episodes).toBe(18);
    expect(q.minutes).toBe(18 * 24);
    expect((await call('/api/queue', { method: 'PUT', as: tok, body: { ids: [2] } })).status).toBe(400);
    const r = (await call('/api/queue', { method: 'PUT', as: tok, body: { ids: [2, 1] } })).data;
    expect(r.items.map((i: any) => i.animeId)).toEqual([2, 1]);
    expect((await call('/api/queue/2', { method: 'DELETE', as: tok })).data.items.map((i: any) => i.animeId)).toEqual([1]);
  });
  it('календарь .ics по секретной ссылке', async () => {
    const { id, tok } = user('neko');
    entry(id, 2, 'watching', 1, { aired: 8 });
    expect((await call('/api/me/calendar-feed', { as: tok })).data.feed).toBeNull();
    const made = (await call('/api/me/calendar-feed', { method: 'POST', as: tok })).data;
    const path = new URL(made.url).pathname;
    expect(path).toMatch(/^\/api\/cal\/[0-9a-f]{48}\.ics$/);
    expect(D1.db.prepare('SELECT token_hash FROM calendar_feeds').get()).not.toEqual({ token_hash: path.slice(9, 57) });
    const ics = await call(path);
    expect(ics.type).toContain('text/calendar');
    expect(ics.data).toContain('BEGIN:VEVENT');
    expect(ics.data).toContain('UID:2-9@nyani.uk');
    expect((await call('/api/cal/' + '0'.repeat(48) + '.ics')).status).toBe(404);
    const again = (await call('/api/me/calendar-feed', { method: 'POST', as: tok })).data;
    expect((await call(path)).status).toBe(404);
    await call('/api/me/calendar-feed', { method: 'DELETE', as: tok });
    expect((await call(new URL(again.url).pathname)).status).toBe(404);
  });
  it('buildIcs экранирует и переносит длинные строки', () => {
    const s = buildIcs([{ id: 1, episode: 2, at: 1_800_000_000, minutes: 24, title: 'Очень, длинное; название '.repeat(4), url: 'x' }], 'https://nyani.uk', 1_800_000_000);
    expect(s).toContain('\\,');
    expect(s).toContain('\\;');
    for (const line of s.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it('оценки серий: только просмотренные, среднее, снятие', async () => {
    const a = user('alice'), b = user('bob');
    entry(a.id, 1, 'watching', 3);
    entry(b.id, 1, 'completed', 12);
    expect((await call('/api/anime/1/episode-ratings', { method: 'PUT', as: a.tok, body: { episode: 5, score: 4 } })).status).toBe(400);
    expect((await call('/api/anime/1/episode-ratings', { method: 'PUT', as: a.tok, body: { episode: 2, score: 6 } })).status).toBe(400);
    await call('/api/anime/1/episode-ratings', { method: 'PUT', as: a.tok, body: { episode: 2, score: 4 } });
    const r = (await call('/api/anime/1/episode-ratings', { method: 'PUT', as: b.tok, body: { episode: 2, score: 5 } })).data;
    expect(r.avg).toBe(4.5);
    const g = (await call('/api/anime/1/episode-ratings', { as: a.tok })).data;
    expect(g.items).toEqual([{ episode: 2, avg: 4.5, count: 2 }]);
    expect(g.mine).toEqual({ 2: 4 });
    await call('/api/anime/1/episode-ratings', { method: 'PUT', as: a.tok, body: { episode: 2, score: null } });
    expect((await call('/api/anime/1/episode-ratings')).data.items).toEqual([{ episode: 2, avg: 5, count: 1 }]);
  });
  it('«+1» с настройкой пропуска филлеров перепрыгивает их', async () => {
    const on = user('on', { skipFillers: true }), off = user('off');
    D1.db.prepare('INSERT INTO guides (anime_id, data, source, updated_at) VALUES (1, ?, ?, ?)').run(JSON.stringify({ fillers: [{ ep: 4, kind: 'filler' }, { ep: 5, kind: 'filler' }, { ep: 7, kind: 'recap' }, { ep: 12, kind: 'filler' }] }), 'test', NOW);
    entry(on.id, 1, 'watching', 2);
    entry(off.id, 1, 'watching', 2);
    const r = (await call('/api/entries/1/plus', { method: 'POST', as: on.tok })).data;
    expect(r.entry.episode).toBe(5);
    expect(r.skippedFillers).toEqual([4, 5]);
    expect((D1.db.prepare('SELECT COUNT(*) AS n FROM watch_log WHERE user_id = ? AND filler_skipped = 1').get(on.id) as any).n).toBe(2);
    expect((await call('/api/entries/1/plus', { method: 'POST', as: off.tok })).data.entry.episode).toBe(3);
    D1.db.prepare('UPDATE entries SET episode = 10 WHERE user_id = ?').run(on.id);
    expect((await call('/api/entries/1/plus', { method: 'POST', as: on.tok })).data.entry.episode).toBe(11);
  });
  it('еженедельное напоминание о заброшенных: одно на человека в неделю', async () => {
    const a = user('alice'), b = user('bob');
    entry(a.id, 1, 'watching', 3, { updated: NOW - 30 * 86400 });
    entry(a.id, 2, 'paused', 1, { updated: NOW - 25 * 86400 });
    entry(a.id, 3, 'watching', 1, { updated: NOW - 100 * 86400 });
    entry(b.id, 1, 'watching', 3, { updated: NOW - 2 * 86400 });
    expect(await staleReminders(env(), NOW)).toBe(1);
    await staleReminders(env(), NOW);
    const rows = D1.db.prepare('SELECT user_id, kind, data FROM notices').all() as any[];
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(a.id);
    expect(JSON.parse(rows[0].data)).toMatchObject({ count: 2, anime: { url: 'anime-2' } });
    const n = (await call('/api/notifications', { as: a.tok })).data.items[0];
    expect(n).toMatchObject({ kind: 'stale', data: { count: 2 }, anime: { url: 'anime-2' } });
  });
});
