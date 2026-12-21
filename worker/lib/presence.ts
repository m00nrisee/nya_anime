// Присутствие на сайте: последний визит и серия дней подряд (дни — в поясе пользователя).
import type { Env } from '../env';
import { tzOffset } from '../../shared/timezone';
import { dayOf } from './history';
import { now } from './http';

/** Порог «в сети»: был на сайте за последние 5 минут. */
export const ONLINE_WINDOW = 300;

export function nextStreak(prev: { day: string | null; streak: number; best: number }, today: string) {
  if (prev.day === today) return { streak: Math.max(1, prev.streak), best: Math.max(prev.best, prev.streak, 1) };
  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  const streak = prev.day === yesterday ? prev.streak + 1 : 1;
  return { streak, best: Math.max(prev.best, streak) };
}

/** Как часто обновлять отметку визита: в 2 раза чаще окна «онлайн», чтобы зелёная точка не мигала, и в 2,5 раза реже прежнего раза в минуту. */
export const ONLINE_TOUCH = ONLINE_WINDOW / 2;

/** Отметить визит: пишем не чаще раза в ONLINE_TOUCH секунд (и сразу — в новый день, для стрика). */
export async function touchOnline(env: Env, userId: number) {
  const t = now();
  const r = await env.DB.prepare('SELECT last_seen_at, seen_day, seen_streak, seen_best, tz FROM users WHERE id = ?').bind(userId).first<{ last_seen_at: number | null; seen_day: string | null; seen_streak: number; seen_best: number; tz: string | null }>();
  if (!r) return;
  const today = dayOf(t, tzOffset(r.tz));
  if (r.seen_day === today && r.last_seen_at && t - r.last_seen_at < ONLINE_TOUCH) return;
  const s = nextStreak({ day: r.seen_day, streak: r.seen_streak, best: r.seen_best }, today);
  await env.DB.prepare('UPDATE users SET last_seen_at = ?, seen_day = ?, seen_streak = ?, seen_best = ? WHERE id = ?').bind(t, today, s.streak, s.best, userId).run();
}
