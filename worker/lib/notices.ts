// Уведомления на сайте: одна таблица notices для всех типов.
// Учитывают блокировки и выключенные пользователем типы.
import type { Env } from '../env';
import { readNotifyPrefs, type NoticeKind } from '../../shared/notices';
import { now } from './http';

export interface NewNotice {
  userId: number;
  kind: NoticeKind;
  actorId?: number | null;
  commentId?: number | null;
  postId?: number | null;
  animeId?: number | null;
  data?: Record<string, unknown>;
  /** Ключ повтора: одинаковое уведомление второй раз не создаётся. */
  dedupe?: string;
}

const keyOf = (n: NewNotice) => n.dedupe ?? [n.kind, n.actorId ?? 0, n.commentId ?? 0, n.postId ?? 0, n.animeId ?? 0].join(':');

/** Создаёт уведомление, если получатель не выключил этот тип и никто из двоих не заблокировал другого. */
export async function pushNotice(env: Env, n: NewNotice) {
  if (n.actorId && n.actorId === n.userId) return;
  const prefs = await env.DB.prepare('SELECT notify_prefs FROM users WHERE id = ?').bind(n.userId).first<{ notify_prefs: string | null }>();
  if (!readNotifyPrefs(prefs?.notify_prefs).types[n.kind]) return;
  await env.DB.prepare(`INSERT OR IGNORE INTO notices (user_id, kind, actor_id, comment_id, post_id, anime_id, data, dedupe, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
    WHERE ?3 IS NULL OR NOT EXISTS (SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?3) OR (blocker_id = ?3 AND target_id = ?1))`)
    .bind(n.userId, n.kind, n.actorId ?? null, n.commentId ?? null, n.postId ?? null, n.animeId ?? null, JSON.stringify(n.data ?? {}), keyOf(n), now()).run();
}

/** Пакетно: одно и то же уведомление многим (новость друга, новая серия). Настройки проверяются в SQL. */
export async function pushMany(env: Env, users: number[], n: Omit<NewNotice, 'userId'>) {
  if (!users.length) return;
  const st = users.filter((id) => id !== n.actorId).map((userId) => env.DB.prepare(`INSERT OR IGNORE INTO notices (user_id, kind, actor_id, comment_id, post_id, anime_id, data, dedupe, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 FROM users u WHERE u.id = ?1
      AND COALESCE(json_extract(u.notify_prefs, '$.types.' || ?2), 1) = 1
      AND (?3 IS NULL OR NOT EXISTS (SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?3) OR (blocker_id = ?3 AND target_id = ?1)))`)
    .bind(userId, n.kind, n.actorId ?? null, n.commentId ?? null, n.postId ?? null, n.animeId ?? null, JSON.stringify(n.data ?? {}), keyOf({ ...n, userId }), now()));
  for (let i = 0; i < st.length; i += 100) await env.DB.batch(st.slice(i, i + 100));
}
