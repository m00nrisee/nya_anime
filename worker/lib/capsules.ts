// Капсула времени: открывается, когда тайтл отмечен «Просмотрено». Отдельный модуль — его вызывает upsertEntry.
import type { Env } from '../env';
import { now } from './http';
import { pushNotice } from './notices';

export async function openCapsules(env: Env, userId: number, animeId: number) {
  const t = now();
  const r = await env.DB.prepare('UPDATE time_capsules SET opened_at = ? WHERE user_id = ? AND anime_id = ? AND opened_at IS NULL').bind(t, userId, animeId).run();
  const n = r.meta.changes ?? 0;
  if (n > 0) await pushNotice(env, { userId, kind: 'capsule', animeId, data: { count: n }, dedupe: `capsule:${animeId}:${t}` });
  return n;
}
