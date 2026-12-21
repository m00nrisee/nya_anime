import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';

vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id, poster: null }),
}));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
const DAY = 86400;

async function call(path: string, opts: { method?: string; as?: string; body?: unknown; raw?: Uint8Array } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.raw) headers['content-type'] = 'image/png';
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
const profile = (as: string, handle: string) =>
  call('/api/social/me', { method: 'PUT', as, body: { handle, displayName: handle.toUpperCase(), enabled: true, showStats: true, compareTaste: false, listsAudience: 'all' } });

beforeEach(() => { D1 = createD1(); });

describe('post comments', () => {
  it('comments on a post, notifies the author and keeps title threads apart', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice'); await profile(b, 'bob');
    const post = (await call('/api/news', { method: 'POST', as: a, body: { title: 'Мой пост', body: 'Текст публикации тут' } })).data.post;
    expect(post.comments).toBe(0);
    expect((await call(`/api/news/${post.id}/comments`, { method: 'POST', body: { body: 'гость' } })).status).toBe(401);
    expect((await call(`/api/news/${post.id}/comments`, { method: 'POST', as: b, body: { body: 'с серией', episode: 2 } })).status).toBe(400);
    const c = await call(`/api/news/${post.id}/comments`, { method: 'POST', as: b, body: { body: 'Классный пост!' } });
    expect(c.status).toBe(200);
    expect(c.data.comment.episode).toBeNull();
    const r = await call(`/api/news/${post.id}/comments`, { method: 'POST', as: a, body: { body: 'Спасибо', parentId: c.data.comment.id } });
    expect(r.status).toBe(200);
    const list = await call(`/api/news/${post.id}/comments`);
    expect(list.data.total).toBe(2);
    expect(list.data.items[0].latest.map((x: any) => x.body)).toEqual(['Спасибо']);
    // В карточке публикации — число комментариев
    expect((await call('/api/news/' + post.id)).data.post.comments).toBe(2);
    // Автор узнаёт о комментарии; ссылка ведёт к публикации
    const n = (await call('/api/notifications', { as: a })).data.items;
    expect(n[0]).toMatchObject({ kind: 'post_comment', post: { id: post.id }, comment: { anime: { id: -post.id } } });
    expect((await call('/api/notifications', { as: b })).data.items[0].kind).toBe('reply');
    // Обсуждения тайтлов и публикаций не смешиваются
    expect((await call(`/api/anime/${post.id}/comments`)).data.total).toBe(0);
    const hot = (await call('/api/community/anime')).data.items;
    expect(hot.some((x: any) => x.id < 0)).toBe(false);
    // Ответ на комментарий из другого обсуждения не принимается
    const t = await call('/api/anime/7/comments', { method: 'POST', as: b, body: { body: 'про тайтл' } });
    expect((await call(`/api/news/${post.id}/comments`, { method: 'POST', as: b, body: { body: 'чужая ветка', parentId: t.data.comment.id } })).status).toBe(404);
    // Публикацию удалили — обсуждение закрыто и пропадает из лент
    expect((await call('/api/news/' + post.id, { method: 'DELETE', as: a })).status).toBe(200);
    expect((await call(`/api/news/${post.id}/comments`)).status).toBe(404);
    expect((await call(`/api/news/${post.id}/comments`, { method: 'POST', as: b, body: { body: 'ещё' } })).status).toBe(404);
    const feed = (await call('/api/community/feed')).data.items;
    expect(feed.map((x: any) => x.body)).toEqual(['про тайтл']);
    expect((await call('/api/notifications', { as: a })).data.items.some((x: any) => x.kind === 'post_comment')).toBe(false);
  });

  it('does not notify on own comments or for missing posts', async () => {
    const a = user('alice');
    await profile(a, 'alice');
    const post = (await call('/api/news', { method: 'POST', as: a, body: { title: 'Мой пост', body: 'Текст публикации тут' } })).data.post;
    expect((await call(`/api/news/${post.id}/comments`, { method: 'POST', as: a, body: { body: 'Сам себе' } })).status).toBe(200);
    expect((await call('/api/notifications', { as: a })).data.items).toEqual([]);
    expect((await call('/api/news/999/comments')).status).toBe(404);
    expect((await call('/api/news/abc/comments')).status).toBe(400);
  });
});

describe('pikuco link', () => {
  it('accepts a nickname or a profile link on pikuco only', async () => {
    const { validLinks, LINK_SERVICES } = await import('../../shared/community');
    const pk = LINK_SERVICES.find((s) => s.id === 'pikuco')!;
    expect(validLinks({ values: { pikuco: 'sunny_chan' } })?.values.pikuco).toBe('sunny_chan');
    expect(pk.url!('sunny_chan')).toBeNull();
    expect(validLinks({ values: { pikuco: 'https://pikuco.ru/user/sunny' } })?.values.pikuco).toBe('https://pikuco.ru/user/sunny');
    expect(pk.url!('https://pikuco.ru/user/sunny')).toBe('https://pikuco.ru/user/sunny');
    expect(pk.text!('https://pikuco.ru/user/sunny')).toBe('sunny');
    expect(pk.text!('https://pikuco.com')).toBe('Pikuco');
    for (const bad of ['http://pikuco.ru/u/x', 'https://pikuco.ru.evil.com/u', 'https://evil-pikuco.com/u', 'https://pikuco.ru/u?x=1', 'javascript:alert(1)', 'https://pikuco.xyz/u'])
      expect(validLinks({ values: { pikuco: bad } }), bad).toBeNull();
  });

  it('shows the link on the public profile', async () => {
    const a = user('alice');
    await profile(a, 'alice');
    const put = await call('/api/social/me', { method: 'PUT', as: a, body: { handle: 'alice', displayName: 'ALICE', enabled: true, showStats: true, compareTaste: false, listsAudience: 'all', links: { values: { pikuco: 'https://pikuco.ru/user/alice' }, hidden: [] } } });
    expect(put.status).toBe(200);
    const p = await call('/api/social/profiles/alice');
    expect(JSON.stringify(p.data)).toContain('https://pikuco.ru/user/alice');
  });
});

describe('pikuco link with a numeric id', () => {
  it('labels a numeric profile address «Pikuco» and prefers the nickname given next to the link', async () => {
    const { LINK_SERVICES, validLinks, pikucoParts, pikucoValue } = await import('../../shared/community');
    const pk = LINK_SERVICES.find((s) => s.id === 'pikuco')!;
    expect(pk.text!('https://pikuco.ru/user/123456')).toBe('Pikuco');
    expect(pk.text!('https://pikuco.ru/id98765')).toBe('Pikuco');
    const v = pikucoValue('https://pikuco.ru/user/123456', '@sunny_chan');
    expect(v).toBe('https://pikuco.ru/user/123456 sunny_chan');
    expect(validLinks({ values: { pikuco: v } })?.values.pikuco).toBe(v);
    expect(pk.text!(v)).toBe('sunny_chan');
    expect(pk.url!(v)).toBe('https://pikuco.ru/user/123456');
    expect(pikucoParts('https://pik')).toEqual({ url: 'https://pik', nick: '' });
    for (const bad of ['https://pikuco.ru/u/1 bad nick', 'https://evil.com/u sunny', 'sunny https://pikuco.ru/u/1', 'https://pikuco.ru/u/1 <b>'])
      expect(validLinks({ values: { pikuco: bad } }), bad).toBeNull();
  });
});
