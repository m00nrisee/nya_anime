import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';

vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id, poster: null, episodes: { count: 12, aired: 12, next: null, prev: null }, durationMin: 24, genres: ['Драма'], kind: 'ТВ', kindAlias: 'tv', year: 2020, malId: 1000 + Number(id), viewingOrder: [], ratings: {} }),
}));
const { default: worker } = await import('../index');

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
function user(login: string) {
  const t = Math.floor(Date.now() / 1000);
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', 'admin', ?)").run(login, login, t).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, t + 86400);
  return 'tok-' + login;
}
beforeEach(() => { D1 = createD1(); });

describe('избранное без списка', () => {
  it('сердечко не добавляет в «В планах» и переезжает в запись при добавлении в список', async () => {
    const u = user('mira');
    expect((await call('/api/favorites/7', { method: 'PUT', as: u, body: { on: true } })).data).toEqual({ entry: null, favorite: true });
    expect((await call('/api/entries', { as: u })).data.items).toHaveLength(0);
    expect((await call('/api/favorites/only', { as: u })).data.items.map((x: any) => x.animeId)).toEqual([7]);
    const page = await call('/api/anime/7', { as: u });
    expect(page.data.favOnly).toBe(true);
    expect(page.data.archive).toBeUndefined();

    const e = await call('/api/entries/7', { method: 'PUT', as: u, body: { status: 'watching' } });
    expect(e.data.entry.favorite).toBe(true);
    expect((await call('/api/favorites/only', { as: u })).data.items).toHaveLength(0);

    // Убрали из списка — в избранном остаётся
    await call('/api/entries/7', { method: 'DELETE', as: u });
    expect((await call('/api/favorites/only', { as: u })).data.items).toHaveLength(1);
    expect((await call('/api/favorites/7', { method: 'PUT', as: u, body: { on: false } })).data.favorite).toBe(false);
    expect((await call('/api/favorites/only', { as: u })).data.items).toHaveLength(0);
  });

  it('у тайтла в списке сердечко ставится в саму запись', async () => {
    const u = user('mira');
    await call('/api/entries/8', { method: 'PUT', as: u, body: { status: 'completed' } });
    const r = await call('/api/favorites/8', { method: 'PUT', as: u, body: { on: true } });
    expect(r.data.entry).toMatchObject({ status: 'completed', favorite: true });
    expect((await call('/api/favorites/only', { as: u })).data.items).toHaveLength(0);
  });
});

const profile = (as: string, handle: string) => call('/api/social/me', { method: 'PUT', as, body: { handle, displayName: handle.toUpperCase(), enabled: true, showStats: false, compareTaste: false } });

describe('ветки комментариев', () => {
  it('ответ на ответ хранит цитату исходного комментария', async () => {
    const a = user('anna'), b = user('boris'), c = user('vera');
    await profile(a, 'anna'); await profile(b, 'boris'); await profile(c, 'vera');
    const root = (await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'Корневой комментарий' } })).data.comment;
    const r1 = (await call('/api/anime/5/comments', { method: 'POST', as: b, body: { body: 'Ответ Бориса на корень', parentId: root.id } })).data.comment;
    expect(r1.quote).toBeNull();
    const r2 = (await call('/api/anime/5/comments', { method: 'POST', as: c, body: { body: 'Вера отвечает Борису', parentId: r1.id } })).data.comment;
    expect(r2.parentId).toBe(root.id);
    expect(r2.replyTo.displayName).toBe('BORIS');
    expect(r2.quote).toEqual({ id: r1.id, text: 'Ответ Бориса на корень', spoiler: false });
    await call('/api/comments/' + r1.id, { method: 'DELETE', as: b });
    const all = (await call(`/api/comments/${root.id}/replies`, { as: a })).data.items;
    expect(all.find((x: any) => x.id === r2.id).quote).toEqual({ id: r1.id, text: null, spoiler: false });
  });
});

describe('общий чат и обсуждения по аниме', () => {
  it('сообщения, ответы, опрос новых и удаление', async () => {
    const a = user('anna'), b = user('boris');
    D1.db.prepare("UPDATE users SET role = 'user' WHERE login = 'boris'").run();
    expect((await call('/api/chat', { method: 'POST', as: a, body: { body: 'привет' } })).status).toBe(403); // без профиля
    await profile(a, 'anna'); await profile(b, 'boris');
    const m1 = (await call('/api/chat', { method: 'POST', as: a, body: { body: 'Всем привет!' } })).data.message;
    const m2 = (await call('/api/chat', { method: 'POST', as: b, body: { body: 'Привет, Анна', replyId: m1.id } })).data.message;
    expect(m2.reply).toEqual({ id: m1.id, name: 'ANNA', text: 'Всем привет!' });
    const guest = (await call('/api/chat')).data;
    expect(guest.items.map((x: any) => x.body)).toEqual(['Всем привет!', 'Привет, Анна']);
    expect(guest.me.state).toBe('guest');
    expect((await call('/api/chat?after=' + m1.id)).data.items).toHaveLength(1);
    expect((await call('/api/chat/' + m1.id, { method: 'DELETE', as: b })).status).toBe(404); // чужое — нельзя
    expect((await call('/api/chat/' + m2.id, { method: 'DELETE', as: b })).status).toBe(200);
    const after = (await call('/api/chat')).data.items;
    expect(after[1]).toMatchObject({ state: 'deleted', body: '' });
    expect((await call('/api/chat', { method: 'POST', as: a, body: { body: 'x'.repeat(501) } })).status).toBe(400);
  });

  it('список тайтлов с обсуждениями, свежие сверху', async () => {
    const a = user('anna');
    await profile(a, 'anna');
    await call('/api/anime/3/comments', { method: 'POST', as: a, body: { body: 'Про третий' } });
    D1.db.prepare('UPDATE comments SET created_at = created_at - 100').run();
    await call('/api/anime/9/comments', { method: 'POST', as: a, body: { body: 'Про девятый', spoiler: true } });
    const items = (await call('/api/community/anime')).data.items;
    expect(items.map((x: any) => x.id)).toEqual([9, 3]);
    expect(items[0]).toMatchObject({ title: 'Тайтл 9', comments: 1, last: { name: 'ANNA', text: null } });
    expect(items[1].last.text).toBe('Про третий');
  });
});

describe('подтверждённые ссылки профиля', () => {
  it('отмечает только совпадающие с привязанным Telegram и Shikimori', async () => {
    const { verifiedLinks } = await import('./profileExtra');
    expect(verifiedLinks({ telegram: 'Nya_Fan', shikimori: 'mira', vk: 'mira' }, 'nya_fan', 'Mira')).toEqual(['telegram', 'shikimori']);
    expect(verifiedLinks({ telegram: 'someone_else' }, 'nya_fan', null)).toEqual([]);
    expect(verifiedLinks({ shikimori: 'mira' }, null, null)).toEqual([]);
  });
});

describe('значок создателя', () => {
  it('есть только у аккаунта, отмеченного миграцией; через API не выдаётся', async () => {
    const a = user('owner'), b = user('guest1');
    await profile(a, 'm00nrisee'); await profile(b, 'other');
    // миграция уже прошла на пустой базе — повторяем её шаг для созданного аккаунта
    D1.db.prepare("UPDATE social_profiles SET badge = 'owner' WHERE handle = 'm00nrisee' COLLATE NOCASE AND user_id IN (SELECT id FROM users WHERE role = 'admin')").run();
    const c = (await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'Привет от создателя' } })).data.comment;
    expect(c.author.badge).toBe('owner');
    expect((await call('/api/social/profiles/m00nrisee')).data.extra.badge).toBe('owner');
    // Попытка выставить значок через сохранение профиля ничего не даёт
    await call('/api/social/me', { method: 'PUT', as: b, body: { handle: 'other', displayName: 'X', enabled: true, showStats: false, compareTaste: false, badge: 'owner' } });
    expect((await call('/api/social/profiles/other')).data.extra.badge).toBeNull();
    const m = (await call('/api/chat', { method: 'POST', as: b, body: { body: 'Привет' } })).data.message;
    expect(m.author.badge).toBeUndefined();
  });
});
