import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { createD1 } from '../test/d1';

// Скрипты очистки тестовых данных перед открытием сайта (scripts/cleanup): удаляют чужое, не трогают владельца
const sql = (f: string) => readFileSync(fileURLToPath(String(new URL('../../scripts/cleanup/' + f, import.meta.url))), 'utf8');
let D1: ReturnType<typeof createD1>;
const t = 1_700_000_000;
const run = (q: string, ...a: unknown[]) => Number(D1.db.prepare(q).run(...(a as any[])).lastInsertRowid);
const count = (q: string) => (D1.db.prepare(q).get() as { n: number }).n;

function person(login: string, role: 'admin' | 'user', handle: string) {
  const id = run("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', ?, ?)", login, login, role, t);
  run('INSERT INTO social_profiles (user_id, handle, display_name, enabled, updated_at) VALUES (?, ?, ?, 1, ?)', id, handle, login, t);
  run("INSERT INTO entries (user_id, anime_id, url, title, status, episode, updated_at) VALUES (?, 1, 'a', 'A', 'watching', 1, ?)", id, t);
  return id;
}
const comment = (user: number, parent: number | null = null, replyCid: number | null = null) =>
  run("INSERT INTO comments (anime_id, anime_url, anime_title, user_id, parent_id, reply_cid, body, created_at) VALUES (1, 'a', 'A', ?, ?, ?, 'текст', ?)", user, parent, replyCid, t);

function seed(ownerHandle = 'm00nrisee') {
  const owner = person('moony', 'admin', ownerHandle), test = person('tester', 'user', 'tester1');
  const ownRoot = comment(owner), testRoot = comment(test);
  const testReplyOnOwn = comment(test, ownRoot);
  comment(owner, ownRoot, testReplyOnOwn); // ответ владельца на чужой ответ в своей ветке — остаётся, цитата снимается
  comment(owner, testRoot); // ответ владельца в чужой ветке — уходит вместе с веткой
  run('INSERT INTO comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)', ownRoot, test, t);
  run('INSERT INTO comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)', ownRoot, owner, t);
  run('UPDATE comments SET likes = 2, replies = 2 WHERE id = ?', ownRoot);
  run("INSERT INTO comment_reports (comment_id, reporter_id, reason, created_at) VALUES (?, ?, 'spam', ?)", ownRoot, test, t);
  const ownChat = run("INSERT INTO chat_messages (user_id, body, created_at) VALUES (?, 'привет', ?)", owner, t);
  const testChat = run("INSERT INTO chat_messages (user_id, body, reply_id, created_at) VALUES (?, 'тест', ?, ?)", test, ownChat, t);
  run("INSERT INTO chat_messages (user_id, body, reply_id, created_at) VALUES (?, 'ответ', ?, ?)", owner, testChat, t);
  const ownPost = run("INSERT INTO posts (user_id, title, body, created_at) VALUES (?, 'Моя', 'текст', ?)", owner, t);
  run("INSERT INTO posts (user_id, title, body, created_at) VALUES (?, 'Тест', 'текст', ?)", test, t);
  run('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)', ownPost, test, t);
  run('UPDATE posts SET likes = 1 WHERE id = ?', ownPost);
  const th = run('INSERT INTO dm_threads (user_lo, user_hi, last_at) VALUES (?, ?, ?)', owner, test, t);
  run("INSERT INTO dm_messages (thread_id, sender_id, body, created_at) VALUES (?, ?, 'лс', ?)", th, test, t);
  run("INSERT INTO notices (user_id, kind, actor_id, comment_id, dedupe, created_at) VALUES (?, 'reply', ?, ?, 'r1', ?)", owner, test, testReplyOnOwn, t);
  run("INSERT INTO notices (user_id, kind, anime_id, dedupe, created_at) VALUES (?, 'episode', 1, 'e1', ?)", owner, t);
  run("INSERT INTO designs (user_id, name, data, created_at) VALUES (?, 'тест', '{}', ?)", test, t);
  return { owner, test, ownRoot, ownPost };
}

beforeEach(() => { D1 = createD1(); });

describe('очистка тестовых данных перед запуском', () => {
  it('пробный прогон ничего не меняет и находит владельца', () => {
    seed();
    const before = count('SELECT COUNT(*) AS n FROM comments');
    const stmts = sql('1-dry-run.sql').split(/;\s*\n/).map((s) => s.trim()).filter((s) => s && !/^--[^\n]*$/.test(s));
    const summary = D1.db.prepare(stmts[0]).get() as Record<string, number>;
    expect(summary).toMatchObject({ owner_found: 1, comments_others: 2, owner_replies_in_others_threads: 1, chat_others: 1, posts_others: 1, dm_threads_all: 1 });
    expect((D1.db.prepare(stmts[1]).all() as { login: string }[]).map((r) => r.login)).toEqual(['tester']);
    expect(count('SELECT COUNT(*) AS n FROM comments')).toBe(before);
  });

  it('удаляет чужой контент, оставляет владельца и пересчитывает счётчики', () => {
    const { owner, ownRoot, ownPost } = seed();
    D1.db.exec(sql('2-remove-test-content.sql'));
    expect(count(`SELECT COUNT(*) AS n FROM comments WHERE user_id <> ${owner}`)).toBe(0);
    expect(count(`SELECT COUNT(*) AS n FROM comments WHERE user_id = ${owner}`)).toBe(2);
    expect(D1.db.prepare('SELECT likes, replies FROM comments WHERE id = ?').get(ownRoot)).toEqual({ likes: 1, replies: 1 });
    expect(count('SELECT COUNT(*) AS n FROM comments WHERE reply_cid IS NOT NULL')).toBe(0);
    expect(count(`SELECT COUNT(*) AS n FROM chat_messages WHERE user_id <> ${owner}`)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM chat_messages')).toBe(2);
    expect(count('SELECT COUNT(*) AS n FROM chat_messages WHERE reply_id IS NOT NULL')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM posts')).toBe(1);
    expect(D1.db.prepare('SELECT likes FROM posts WHERE id = ?').get(ownPost)).toEqual({ likes: 0 });
    for (const tb of ['comment_reports', 'dm_messages', 'dm_threads', 'designs', 'post_likes']) expect(count(`SELECT COUNT(*) AS n FROM ${tb}`)).toBe(0);
    // Уведомление о новой серии остаётся, уведомление от тестового аккаунта — нет
    expect((D1.db.prepare('SELECT kind FROM notices').all() as { kind: string }[]).map((r) => r.kind)).toEqual(['episode']);
    // Аккаунты и списки не тронуты
    expect(count('SELECT COUNT(*) AS n FROM users')).toBe(2);
    expect(count('SELECT COUNT(*) AS n FROM entries')).toBe(2);
  });

  it('удаление аккаунтов оставляет только владельца со всеми его данными', () => {
    const { owner } = seed();
    D1.db.exec(sql('3-remove-other-accounts.sql'));
    expect((D1.db.prepare('SELECT id FROM users').all() as { id: number }[]).map((r) => r.id)).toEqual([owner]);
    expect(count('SELECT COUNT(*) AS n FROM entries')).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM social_profiles')).toBe(1);
  });

  it('без владельца (другой ник или не админ) ничего не удаляется', () => {
    seed('someone-else');
    const snapshot = () => ['users', 'comments', 'chat_messages', 'posts', 'dm_messages', 'designs', 'comment_likes'].map((tb) => count(`SELECT COUNT(*) AS n FROM ${tb}`));
    const before = snapshot();
    D1.db.exec(sql('2-remove-test-content.sql'));
    D1.db.exec(sql('3-remove-other-accounts.sql'));
    expect(snapshot()).toEqual(before);
    expect(count('SELECT COUNT(*) AS n FROM comment_reports')).toBe(1);
  });

  it('удаление комментариев владельца оставляет его новости и списки', () => {
    const { owner } = seed();
    D1.db.exec(sql('2-remove-test-content.sql'));
    D1.db.exec(sql('3-remove-other-accounts.sql'));
    D1.db.exec(sql('4-remove-owner-comments.sql'));
    expect(count('SELECT COUNT(*) AS n FROM comments')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM comment_likes')).toBe(0);
    expect(count(`SELECT COUNT(*) AS n FROM posts WHERE user_id = ${owner}`)).toBe(1);
    expect(count(`SELECT COUNT(*) AS n FROM entries WHERE user_id = ${owner}`)).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM users')).toBe(1);
  });
});
