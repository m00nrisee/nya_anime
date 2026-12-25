import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { cleanBody, hasLink, parseProfileExtras, policyAllows, safeAvatar } from './community';

// Тайтлы не запрашиваем у Yummy: подставляем минимальную карточку
vi.mock('./yani', async (orig) => ({
  ...(await orig<typeof import('./yani')>()),
  getAnime: async (id: string | number) => ({ id: Number(id), url: 'anime-' + id, title: 'Тайтл ' + id }),
}));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
const DAY = 86400;

async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  return { status: res.status, data: (await res.json()) as any };
}
/** Аккаунт с сессией; age — сколько секунд назад зарегистрирован. */
function user(login: string, age = 30 * DAY, role = 'user') {
  const t = Math.floor(Date.now() / 1000);
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', ?, ?)").run(login, login, role, t - age).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, t + DAY);
  return 'tok-' + login;
}
const profile = (as: string, handle: string, extra: Record<string, unknown> = {}) =>
  call('/api/social/me', { method: 'PUT', as, body: { handle, displayName: handle.toUpperCase(), enabled: true, showStats: false, compareTaste: false, ...extra } });

beforeEach(() => { D1 = createD1(); });

describe('community helpers', () => {
  it('cleans text and rejects empty or oversized bodies', () => {
    expect(cleanBody('  привет\r\n\n\n\nмир\u202e  ', 100)).toBe('привет\n\nмир');
    expect(cleanBody('   ', 100)).toBeNull();
    expect(cleanBody('x'.repeat(101), 100)).toBeNull();
    expect(cleanBody(5, 100)).toBeNull();
  });
  it('detects links and enforces message policies', () => {
    expect(hasLink('смотри https://x.test')).toBe(true);
    expect(hasLink('заходи на spam.ru')).toBe(true);
    expect(hasLink('серия 5. Отлично')).toBe(false);
    expect(policyAllows('none', true, false)).toBe(false);
    expect(policyAllows('mutual', false, false)).toBe(false);
    expect(policyAllows('mutual', true, false)).toBe(true);
    expect(policyAllows('none', false, true)).toBe(true);
  });
  it('accepts only Yummy poster avatars and valid extras', () => {
    expect(safeAvatar('https://static.yani.tv/posters/big/1.webp?x=1')).toBe('https://static.yani.tv/posters/big/1.webp');
    expect(safeAvatar('https://evil.test/a.webp')).toBeNull();
    expect(parseProfileExtras({ dmPolicy: 'everyone' })).toBeNull();
    expect(parseProfileExtras({ bio: '', showLists: true })).toEqual({ bio: '', showLists: true, listsAudience: 'all' });
    // Аватарка больше не задаётся адресом в настройках
    expect(parseProfileExtras({ avatar: 'https://static.yani.tv/posters/big/1.webp' })).toEqual({});
  });
});

describe('comments', () => {
  it('lets guests read, requires a public profile to write', async () => {
    const r = await call('/api/anime/5/comments');
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ total: 0, items: [], me: { state: 'guest' } });
    const a = user('alice');
    expect((await call('/api/anime/5/comments', { as: a })).data.me.state).toBe('no_profile');
    expect((await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'Привет' } })).status).toBe(403);
    expect((await call('/api/anime/5/comments', { method: 'POST', body: { body: 'Привет' } })).status).toBe(401);
  });

  it('rejects reserved handles for regular users', async () => {
    const a = user('alice');
    expect((await profile(a, 'admin')).status).toBe(400);
    expect((await profile(a, 'alice')).status).toBe(200);
  });

  it('posts, replies, notifies, likes and counts', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice');
    await profile(b, 'bob');
    const c = await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'Отличный тайтл', spoiler: false } });
    expect(c.status).toBe(200);
    expect(c.data.comment).toMatchObject({ body: 'Отличный тайтл', mine: true, author: { handle: 'alice' } });
    const reply = await call('/api/anime/5/comments', { method: 'POST', as: b, body: { body: 'Согласен', parentId: c.data.comment.id } });
    expect(reply.status).toBe(200);
    // Ответ на ответ прикрепляется к корню и помнит, кому отвечали
    const nested = await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'Спасибо', parentId: reply.data.comment.id } });
    expect(nested.data.comment).toMatchObject({ parentId: c.data.comment.id, replyTo: { handle: 'bob' } });

    const page = await call('/api/anime/5/comments', { as: b });
    expect(page.data.total).toBe(3);
    expect(page.data.items).toHaveLength(1);
    expect(page.data.items[0].replies).toBe(2);
    expect(page.data.items[0].latest.map((x: any) => x.body)).toEqual(['Согласен', 'Спасибо']);

    expect((await call('/api/community/counts', { as: a })).data).toMatchObject({ notifications: 1, handle: 'alice' });
    const like = await call(`/api/comments/${c.data.comment.id}/like`, { method: 'POST', as: b });
    expect(like.data).toEqual({ liked: true, disliked: false, likes: 1, dislikes: 0 });
    expect((await call(`/api/comments/${c.data.comment.id}/like`, { method: 'POST', as: a })).status).toBe(400);
    const n = await call('/api/notifications', { as: a });
    expect(n.data.items.map((x: any) => x.kind).sort()).toEqual(['like', 'reply']);
    await call('/api/notifications/seen', { method: 'POST', as: a, body: {} });
    expect((await call('/api/community/counts', { as: a })).data.notifications).toBe(0);
    // Дизлайк снимает лайк, повторный дизлайк снимает дизлайк; уведомлений о дизлайке нет
    const cid = c.data.comment.id;
    expect((await call(`/api/comments/${cid}/dislike`, { method: 'POST', as: b })).data).toEqual({ liked: false, disliked: true, likes: 0, dislikes: 1 });
    expect((await call(`/api/comments/${cid}/dislike`, { method: 'POST', as: a })).status).toBe(400);
    const own = (await call('/api/anime/5/comments', { as: b })).data.items[0];
    expect(own).toMatchObject({ liked: false, disliked: true, likes: 0, dislikes: 1 });
    expect((await call('/api/community/counts', { as: a })).data.notifications).toBe(0);
    expect((await call(`/api/comments/${cid}/like`, { method: 'POST', as: b })).data).toEqual({ liked: true, disliked: false, likes: 1, dislikes: 0 });
    expect((await call(`/api/comments/${cid}/like`, { method: 'POST', as: b })).data).toEqual({ liked: false, disliked: false, likes: 0, dislikes: 0 });

    const feed = await call('/api/community/feed');
    expect(feed.data.items).toHaveLength(3);
    expect(feed.data.items[0].anime).toEqual({ id: 5, url: 'anime-5', title: 'Тайтл 5' });
  });

  it('discusses a single episode: filter, counts, replies inherit the episode', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice');
    await profile(b, 'bob');
    const general = (await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'Про тайтл в целом' } })).data.comment;
    expect(general.episode).toBeNull();
    const e3 = (await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'Третья серия огонь', episode: 3 } })).data.comment;
    expect(e3.episode).toBe(3);
    await call('/api/anime/5/comments', { method: 'POST', as: b, body: { body: 'Финал седьмой', episode: 7 } });
    const reply = (await call('/api/anime/5/comments', { method: 'POST', as: b, body: { body: 'Согласен', parentId: e3.id, episode: 9 } })).data.comment;
    expect(reply.episode).toBe(3);
    expect((await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'x', episode: 0 } })).status).toBe(400);
    expect((await call('/api/anime/5/comments', { method: 'POST', as: a, body: { body: 'x', episode: 'три' } })).status).toBe(400);
    const all = (await call('/api/anime/5/comments')).data;
    expect(all.items).toHaveLength(3);
    expect(all.total).toBe(4);
    expect(all.episodes).toEqual([{ episode: 3, count: 1 }, { episode: 7, count: 1 }]);
    const only3 = (await call('/api/anime/5/comments?episode=3')).data;
    expect(only3.items.map((c: any) => c.id)).toEqual([e3.id]);
    expect(only3.total).toBe(2);
    expect(only3.items[0].latest.map((c: any) => c.id)).toEqual([reply.id]);
    expect((await call('/api/anime/5/comments?episode=abc')).data.items).toHaveLength(3);
  });
  it('keeps a placeholder for deleted comments with replies and hides blocked authors', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice');
    await profile(b, 'bob');
    const root = (await call('/api/anime/7/comments', { method: 'POST', as: a, body: { body: 'Корень' } })).data.comment;
    await call('/api/anime/7/comments', { method: 'POST', as: b, body: { body: 'Ответ', parentId: root.id } });
    expect((await call(`/api/comments/${root.id}`, { method: 'DELETE', as: b })).status).toBe(404);
    expect((await call(`/api/comments/${root.id}`, { method: 'DELETE', as: a })).status).toBe(200);
    const page = await call('/api/anime/7/comments');
    expect(page.data.items[0]).toMatchObject({ state: 'deleted', body: '', replies: 1 });

    await call('/api/social/profiles/bob/block', { method: 'POST', as: a, body: {} });
    const mine = await call('/api/anime/7/comments', { as: a });
    expect(mine.data.items[0].latest).toEqual([]);
    const other = (await call('/api/anime/7/comments', { method: 'POST', as: a, body: { body: 'Новый' } })).data.comment;
    expect((await call('/api/anime/7/comments', { method: 'POST', as: b, body: { body: 'Ответ', parentId: other.id } })).status).toBe(403);
  });

  it('rejects links from new accounts, duplicates and auto-hides after three reports', async () => {
    const fresh = user('newbie', 60);
    await profile(fresh, 'newbie');
    expect((await call('/api/anime/9/comments', { method: 'POST', as: fresh, body: { body: 'заходи на spam.ru' } })).status).toBe(400);
    const c = (await call('/api/anime/9/comments', { method: 'POST', as: fresh, body: { body: 'Обычный текст' } })).data.comment;
    expect((await call('/api/anime/9/comments', { method: 'POST', as: fresh, body: { body: 'Обычный текст' } })).status).toBe(409);
    for (const name of ['r1', 'r2', 'r3']) {
      const t = user(name);
      expect((await call(`/api/comments/${c.id}/report`, { method: 'POST', as: t, body: { reason: 'spam' } })).status).toBe(200);
    }
    expect((await call('/api/anime/9/comments')).data.items).toEqual([]);
    expect((await call('/api/anime/9/comments', { as: fresh })).data.items[0]).toMatchObject({ state: 'hidden', body: 'Обычный текст' });
    const admin = user('boss', 30 * DAY, 'admin');
    const reports = await call('/api/admin/community-reports', { as: admin });
    expect(reports.data.items[0]).toMatchObject({ type: 'comment', reports: 3, targetState: 'hidden' });
    expect((await call('/api/admin/community-reports', { as: fresh })).status).toBe(403);
    await call(`/api/admin/community-reports/comment/${c.id}`, { method: 'POST', as: admin, body: { action: 'restore' } });
    expect((await call('/api/anime/9/comments')).data.items[0].state).toBe('visible');
  });
});

describe('direct messages', () => {
  it('shows the sender when the peer has read the message', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice', { dmPolicy: 'all' }); await profile(b, 'bob', { dmPolicy: 'all' });
    const send = async (as: string, to: string, text: string) => (await call('/api/dm/' + to, { method: 'POST', as, body: { body: text } })).data.message.id as number;
    const seen = async () => ({ peerRead: (await call('/api/dm/bob', { as: a })).data.peerRead, list: (await call('/api/dm', { as: a })).data.items[0].last.read });
    const first = await send(a, 'bob', 'Привет');
    expect(await seen()).toEqual({ peerRead: 0, list: false });
    // Список диалогов Боба ещё не открывает переписку
    await call('/api/dm', { as: b });
    expect((await seen()).list).toBe(false);
    await call('/api/dm/alice', { as: b });
    expect(await seen()).toEqual({ peerRead: first, list: true });
    await send(a, 'bob', 'Ты тут?');
    expect(await seen()).toEqual({ peerRead: first, list: false });
    // Моё чтение не выдаётся за чтение собеседника
    const reply = await send(b, 'alice', 'Тут');
    expect((await call('/api/dm/alice', { as: b })).data.peerRead).toBeLessThan(reply);
    await call('/api/dm/bob', { as: a });
    expect((await call('/api/dm/alice', { as: b })).data.peerRead).toBe(reply);
  });

  it('respects policies, counts unread, clears and reports', async () => {
    const a = user('alice'), b = user('bob'), c = user('carol'), admin = user('boss', 30 * DAY, 'admin');
    await profile(a, 'alice', { dmPolicy: 'none' });
    await profile(b, 'bob');
    await profile(c, 'carol', { dmPolicy: 'mutual' });
    // Алиса не принимает сообщения, но может написать сама — тогда Боб ответит
    expect((await call('/api/dm/alice', { method: 'POST', as: b, body: { body: 'Привет' } })).status).toBe(403);
    expect((await call('/api/dm/bob', { method: 'POST', as: a, body: { body: 'Привет, Боб' } })).status).toBe(200);
    const sent = await call('/api/dm/alice', { method: 'POST', as: b, body: { body: 'Привет, Алиса' } });
    expect(sent.status).toBe(200);
    expect((await call('/api/community/counts', { as: a })).data.messages).toBe(1);
    const list = await call('/api/dm', { as: a });
    expect(list.data.items).toHaveLength(1);
    expect(list.data.items[0]).toMatchObject({ peer: { handle: 'bob' }, unread: 1, last: { body: 'Привет, Алиса', mine: false } });
    const conv = await call('/api/dm/bob', { as: a });
    expect(conv.data.messages.map((m: any) => [m.mine, m.body])).toEqual([[true, 'Привет, Боб'], [false, 'Привет, Алиса']]);
    expect((await call('/api/community/counts', { as: a })).data.messages).toBe(0);

    // Взаимная подписка открывает личку для политики «только взаимные»
    expect((await call('/api/dm/carol', { method: 'POST', as: b, body: { body: 'Привет' } })).status).toBe(403);
    await call('/api/social/profiles/carol/follow', { method: 'POST', as: b, body: {} });
    await call('/api/social/profiles/bob/follow', { method: 'POST', as: c, body: {} });
    expect((await call('/api/dm/carol', { method: 'POST', as: b, body: { body: 'Привет' } })).status).toBe(200);
    expect((await call('/api/notifications', { as: c })).data.items[0]).toMatchObject({ kind: 'follow', actor: { handle: 'bob' } });

    // Жалоба хранит копию текста, удаление своего сообщения стирает текст у обоих
    const mid = sent.data.message.id;
    expect((await call(`/api/dm/messages/${mid}/report`, { method: 'POST', as: b, body: {} })).status).toBe(404);
    expect((await call(`/api/dm/messages/${mid}/report`, { method: 'POST', as: a, body: {} })).status).toBe(200);
    const rep = await call('/api/admin/community-reports', { as: admin });
    expect(rep.data.items.find((x: any) => x.type === 'message')).toMatchObject({ body: 'Привет, Алиса', author: { handle: 'bob' } });
    expect((await call(`/api/dm/messages/${mid}`, { method: 'DELETE', as: b })).status).toBe(200);
    expect((await call('/api/dm/bob', { as: a })).data.messages[1]).toMatchObject({ deleted: true, body: '' });

    // Скрыть диалог у себя: у собеседника он остаётся
    await call('/api/dm/bob', { method: 'DELETE', as: a });
    expect((await call('/api/dm', { as: a })).data.items).toEqual([]);
    expect((await call('/api/dm', { as: b })).data.items.length).toBe(2);

    // Блокировка закрывает переписку в обе стороны
    await call('/api/social/profiles/carol/block', { method: 'POST', as: b, body: {} });
    expect((await call('/api/dm/bob', { method: 'POST', as: c, body: { body: 'Эй' } })).status).toBe(403);
  });
});

describe('profile extras', () => {
  it('shows lists without private scores only when allowed', async () => {
    const a = user('alice'), b = user('bob');
    await profile(a, 'alice', { bio: 'Люблю сёнэн', showLists: false });
    await profile(b, 'bob');
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, score, title, url, updated_at) VALUES (1, 5, 'watching', 3, 9, 'Тайтл', 'anime-5', 1)").run();
    let p = await call('/api/social/profiles/alice', { as: b });
    expect(p.data.extra).toMatchObject({ bio: 'Люблю сёнэн', lists: null, canMessage: true, friends: 0 });
    await profile(a, 'alice', { showLists: true });
    await call('/api/social/profiles/alice/follow', { method: 'POST', as: b, body: {} });
    p = await call('/api/social/profiles/alice');
    expect(p.data.extra.lists.watching[0]).toMatchObject({ id: 5, url: 'anime-5', title: 'Тайтл', poster: null, episode: 3, total: null, year: null });
    expect(JSON.stringify(p.data.extra.lists)).not.toContain('score');
    // Заявка в одну сторону — ещё не дружба
    expect(p.data.extra.friends).toBe(0);
    expect(p.data.extra.bio).toBe('Люблю сёнэн');
    expect((await call('/api/friends', { as: a })).data.incoming.map((x: any) => x.handle)).toEqual(['bob']);
    await call('/api/social/profiles/bob/follow', { method: 'POST', as: a, body: {} });
    expect((await call('/api/social/profiles/alice/friends')).data.items).toEqual([{ handle: 'bob', displayName: 'BOB', avatar: null, banner: null }]);
    expect((await call('/api/social/profiles/alice')).data.extra.friends).toBe(1);
    const n = await call('/api/notifications', { as: b });
    expect(n.data.items.map((x: any) => x.kind)).toContain('friend');
    // Удаление из друзей убирает связь в обе стороны
    await call('/api/social/profiles/alice/follow', { method: 'DELETE', as: b });
    expect((await call('/api/friends', { as: a })).data).toMatchObject({ friends: [], incoming: [], outgoing: [] });
  });
});
