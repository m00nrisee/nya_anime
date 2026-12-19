import { beforeEach, describe, expect, it } from 'vitest';
import { createD1 } from '../test/d1';
import { hashPassword } from './auth';
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
const now = () => Math.floor(Date.now() / 1000);

async function call(path: string, as: string, body: unknown) {
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: 'POST', headers: { cookie: 'nya_s=' + as, 'content-type': 'application/json' }, body: JSON.stringify(body) }), env(), exec);
  return { status: res.status, cookie: res.headers.get('set-cookie') || '', data: (await res.json()) as any };
}
async function user(login: string, role = 'user') {
  const { hash, salt } = await hashPassword('пароль-' + login);
  const id = Number(D1.db.prepare('INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(login, login, hash, salt, role, now()).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, now() + 86400);
  return id;
}
const comment = (uid: number, parent: number | null = null) => Number(D1.db.prepare("INSERT INTO comments (anime_id, anime_url, anime_title, user_id, parent_id, body, created_at) VALUES (1, 'a', 'A', ?, ?, 'текст', ?)").run(uid, parent, now()).lastInsertRowid);
const one = (sql: string, ...a: unknown[]) => D1.db.prepare(sql).get(...(a as any[])) as any;

beforeEach(() => { D1 = createD1(); });

describe('удаление аккаунта', () => {
  it('неверный пароль — 401, аккаунт на месте', async () => {
    const id = await user('neko');
    const r = await call('/api/me/delete', 'tok-neko', { password: 'не тот' });
    expect(r.status).toBe(401);
    expect(one('SELECT COUNT(*) AS n FROM users WHERE id = ?', id).n).toBe(1);
  });
  it('администратора так удалить нельзя', async () => {
    await user('boss', 'admin');
    expect((await call('/api/me/delete', 'tok-boss', { password: 'пароль-boss' })).status).toBe(403);
  });
  it('без входа — 401', async () => {
    expect((await call('/api/me/delete', 'tok-nobody', { password: 'x' })).status).toBe(401);
  });
  it('удаляет данные и пересчитывает лайки и ответы у чужих записей', async () => {
    const other = await user('other');
    const me = await user('neko');
    const root = comment(other);
    comment(me, root);
    comment(other, root);
    D1.db.prepare('UPDATE comments SET replies = 2, likes = 1 WHERE id = ?').run(root);
    D1.db.prepare('INSERT INTO comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)').run(root, me, now());
    const post = Number(D1.db.prepare("INSERT INTO posts (user_id, title, body, likes, created_at) VALUES (?, 'T', 'B', 1, ?)").run(other, now()).lastInsertRowid);
    D1.db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(post, me, now());
    const r = await call('/api/me/delete', 'tok-neko', { password: 'пароль-neko' });
    expect(r.status).toBe(200);
    expect(r.cookie).toContain('Max-Age=0');
    expect(one('SELECT COUNT(*) AS n FROM users WHERE id = ?', me).n).toBe(0);
    expect(one('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', me).n).toBe(0);
    expect(one('SELECT COUNT(*) AS n FROM comments WHERE user_id = ?', me).n).toBe(0);
    expect(one('SELECT replies, likes FROM comments WHERE id = ?', root)).toEqual({ replies: 1, likes: 0 });
    expect(one('SELECT likes FROM posts WHERE id = ?', post).likes).toBe(0);
    expect(one('SELECT COUNT(*) AS n FROM users WHERE id = ?', other).n).toBe(1);
  });
});
