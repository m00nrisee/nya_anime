import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';

vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id, poster: null, episodes: { count: 12, aired: 12, next: null, prev: null }, durationMin: 24, genres: ['Драма'], kind: 'ТВ', year: 2020, malId: 1000 + Number(id) }),
}));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
const DAY = 86400;
const LONG = 'Это развёрнутая рецензия. '.repeat(12);

async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  const type = res.headers.get('content-type') || '';
  return { status: res.status, data: type.includes('json') ? ((await res.json()) as any) : await res.text() };
}
function user(login: string, role = 'user') {
  const t = Math.floor(Date.now() / 1000);
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', ?, ?)").run(login, login, role, t - 30 * DAY).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, t + DAY);
  return 'tok-' + login;
}
const profile = (as: string, handle: string) =>
  call('/api/social/me', { method: 'PUT', as, body: { handle, displayName: handle.toUpperCase(), enabled: true, showStats: true, compareTaste: false, listsAudience: 'all' } });

beforeEach(() => { D1 = createD1(); });

describe('official news', () => {
  it('only moderation publishes, without a public profile, and nobody can report it', async () => {
    const admin = user('boss', 'admin'), u = user('mira');
    await profile(u, 'mira');
    expect((await call('/api/news', { method: 'POST', as: u, body: { kind: 'official', title: 'Обновление', body: 'Добавили новый каталог.' } })).status).toBe(403);
    const p = await call('/api/news', { method: 'POST', as: admin, body: { kind: 'official', tag: 'feature', title: 'Новый каталог', body: 'Фильтры теперь открываются окном.' } });
    expect(p.status).toBe(200);
    expect(p.data.post).toMatchObject({ kind: 'official', tag: 'feature', author: { displayName: 'Команда Nya', handle: '' } });
    const list = await call('/api/news?kind=official');
    expect(list.data.items.map((x: any) => x.id)).toEqual([p.data.post.id]);
    // Обычная новость в ленту официальных не попадает
    await call('/api/news', { method: 'POST', as: u, body: { title: 'Моя новость', body: 'Посмотрела новый сезон.' } });
    expect((await call('/api/news?kind=official')).data.items).toHaveLength(1);
    expect((await call('/api/news')).data.items).toHaveLength(2);
    await call(`/api/news/${p.data.post.id}/report`, { method: 'POST', as: u, body: { reason: 'spam' } });
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM post_reports').get()).toMatchObject({ n: 0 });
    expect((await call(`/api/news/${p.data.post.id}`, { method: 'DELETE', as: u })).status).toBe(403);
    expect((await call(`/api/news/${p.data.post.id}`, { method: 'DELETE', as: admin })).status).toBe(200);
  });
});

describe('reviews and articles', () => {
  it('needs a score and a title, allows one review per title and sums them up', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice'); await profile(b, 'bob');
    expect((await call('/api/news', { method: 'POST', as: a, body: { kind: 'review', title: 'Шедевр', body: LONG, animeId: 5 } })).status).toBe(400);
    expect((await call('/api/news', { method: 'POST', as: a, body: { kind: 'review', title: 'Шедевр', body: 'коротко', animeId: 5, score: 9 } })).status).toBe(400);
    expect((await call('/api/news', { method: 'POST', as: a, body: { kind: 'review', title: 'Шедевр', body: LONG, score: 9 } })).status).toBe(400);
    const r1 = await call('/api/news', { method: 'POST', as: a, body: { kind: 'review', title: 'Шедевр', body: LONG, animeId: 5, score: 9 } });
    expect(r1.status).toBe(200);
    expect(r1.data.post).toMatchObject({ kind: 'review', score: 9, anime: { id: 5 } });
    D1.db.prepare("DELETE FROM auth_limits").run();
    expect((await call('/api/news', { method: 'POST', as: a, body: { kind: 'review', title: 'Ещё раз', body: LONG, animeId: 5, score: 3 } })).status).toBe(409);
    await call('/api/news', { method: 'POST', as: b, body: { kind: 'review', title: 'Неплохо', body: LONG, animeId: 5, score: 6 } });
    D1.db.prepare("DELETE FROM auth_limits").run();
    await call('/api/news', { method: 'POST', as: b, body: { kind: 'article', title: 'Разбор финала', body: LONG + LONG, animeId: 5 } });
    const page = await call('/api/anime/5/reviews', { as: a });
    expect(page.data.summary).toEqual({ reviews: 2, articles: 1, avg: 7.5 });
    expect(page.data.mine).toBe(r1.data.post.id);
    expect((await call('/api/anime/5/reviews?kind=article')).data.items).toHaveLength(1);
    // Автор меняет оценку при правке
    const e = await call(`/api/news/${r1.data.post.id}`, { method: 'PUT', as: a, body: { title: 'Шедевр', body: LONG, score: 10 } });
    expect(e.data.post.score).toBe(10);
  });
});
