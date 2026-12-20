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
function png(w: number, h: number) {
  const b = new Uint8Array(40);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

beforeEach(() => { D1 = createD1(); });

describe('post images', () => {
  it('uploads, serves and puts a cover and inline images into a post', async () => {
    const a = user('alice');
    expect((await call('/api/post-images', { method: 'POST', as: a, raw: png(800, 400) })).status).toBe(403); // профиль закрыт
    await profile(a, 'alice');
    expect((await call('/api/post-images', { method: 'POST', raw: png(800, 400) })).status).toBe(401);
    expect((await call('/api/post-images', { method: 'POST', as: a, raw: new Uint8Array(40) })).status).toBe(400);
    expect((await call('/api/post-images', { method: 'POST', as: a, raw: png(5000, 400) })).status).toBe(400);
    const c = await call('/api/post-images', { method: 'POST', as: a, raw: png(1200, 600) });
    const i = await call('/api/post-images', { method: 'POST', as: a, raw: png(600, 600) });
    expect(c.status).toBe(200);
    expect(c.data).toMatchObject({ width: 1200, height: 600 });
    expect(c.data.url).toBe('/api/post-images/' + c.data.key);
    const got = await call(c.data.url);
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/png');
    expect(got.headers.get('content-security-policy')).toContain('sandbox');
    expect((await call('/api/post-images/' + 'f'.repeat(32))).status).toBe(404);

    const body = `Первый абзац новости.\n[img:${i.data.key}]\nВторой абзац.`;
    const p = await call('/api/news', { method: 'POST', as: a, body: { title: 'С картинками', body, cover: c.data.url } });
    expect(p.status).toBe(200);
    expect(p.data.post).toMatchObject({ cover: c.data.url, ownCover: true, body });
    // В ленте — текст без вставок и обложка
    const feed = (await call('/api/news')).data.items[0];
    expect(feed.body).toBe('Первый абзац новости.\n\nВторой абзац.');
    expect(feed.truncated).toBe(true);
    expect(feed.cover).toBe(c.data.url);
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM post_images WHERE post_id = ?').get(p.data.post.id)).toMatchObject({ n: 2 });

    // Правка без cover оставляет обложку; null убирает — обложкой становится первая картинка текста
    const id = p.data.post.id;
    expect((await call('/api/news/' + id, { method: 'PUT', as: a, body: { title: 'С картинками', body } })).data.post.cover).toBe(c.data.url);
    const e = await call('/api/news/' + id, { method: 'PUT', as: a, body: { title: 'С картинками', body, cover: null } });
    expect(e.data.post).toMatchObject({ cover: i.data.url, ownCover: false });
    // Убранная обложка удалена из базы, картинка из текста осталась
    expect(D1.db.prepare('SELECT COUNT(*) AS n FROM post_images WHERE post_id = ?').get(id)).toMatchObject({ n: 1 });
    expect((await call(c.data.url)).status).toBe(404);
  });

  it('weekly cleanup removes images that were never published', async () => {
    const a = user('alice');
    await profile(a, 'alice');
    const old = (await call('/api/post-images', { method: 'POST', as: a, raw: png(100, 100) })).data.key;
    const fresh = (await call('/api/post-images', { method: 'POST', as: a, raw: png(100, 100) })).data.key;
    D1.db.prepare('UPDATE post_images SET created_at = created_at - ? WHERE key = ?').run(3 * DAY, old);
    const { cleanupTools } = await import('./tools');
    await cleanupTools(env());
    const keys = (D1.db.prepare('SELECT key FROM post_images').all() as { key: string }[]).map((r) => r.key);
    expect(keys).toEqual([fresh]);
  });

  it('rejects unknown images, foreign urls and too many inline images', async () => {
    const a = user('alice');
    await profile(a, 'alice');
    const ghost = 'a'.repeat(32);
    expect((await call('/api/news', { method: 'POST', as: a, body: { title: 'Новость', body: `Текст новости.\n[img:${ghost}]` } })).data.error).toMatch(/Картинка не найдена/);
    expect((await call('/api/news', { method: 'POST', as: a, body: { title: 'Новость', body: 'Текст новости здесь.', cover: 'https://evil.test/x.png' } })).status).toBe(400);
    const k = (await call('/api/post-images', { method: 'POST', as: a, raw: png(100, 100) })).data.key;
    const many = 'Много картинок.\n' + Array.from({ length: 11 }, (_, n) => `[img:${n.toString(16).padStart(32, '0')}]`).join('\n');
    expect((await call('/api/news', { method: 'POST', as: a, body: { title: 'Новость', body: many } })).data.error).toMatch(/Не больше 10/);
    // Одни картинки без текста не проходят минимум длины
    expect((await call('/api/news', { method: 'POST', as: a, body: { title: 'Новость', body: `[img:${k}]` } })).status).toBe(400);
  });

  it('does not let a post use somebody else\'s image', async () => {
    const a = user('alice'), m = user('mallory');
    await profile(a, 'alice');
    await profile(m, 'mallory');
    const k = (await call('/api/post-images', { method: 'POST', as: a, raw: png(100, 100) })).data.key;
    // Чужая непривязанная картинка
    expect((await call('/api/news', { method: 'POST', as: m, body: { title: 'Новость', body: `Чужая картинка здесь.\n[img:${k}]` } })).data.error).toMatch(/Картинка не найдена/);
    expect((await call('/api/news', { method: 'POST', as: m, body: { title: 'Новость', body: 'Чужая обложка здесь.', cover: '/api/post-images/' + k } })).data.error).toMatch(/Картинка не найдена/);
    // Чужая уже опубликованная картинка
    const own = await call('/api/news', { method: 'POST', as: a, body: { title: 'Своя', body: `Своя картинка здесь.\n[img:${k}]` } });
    expect(own.status).toBe(200);
    expect((await call('/api/news', { method: 'POST', as: m, body: { title: 'Новость', body: `Чужая картинка здесь.\n[img:${k}]` } })).data.error).toMatch(/Картинка не найдена/);
    // Автор правит свою публикацию с той же картинкой
    const pid = own.data.post?.id ?? own.data.id;
    expect((await call('/api/news/' + pid, { method: 'PUT', as: a, body: { title: 'Своя', body: `Своя картинка, правка.\n[img:${k}]` } })).status).toBe(200);
  });
});
