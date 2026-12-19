// BACKEND-005: очередь уведомлений о новых сериях. Дедупликация по (пользователь, тайтл, серия),
// ограниченные повторы, режимы «сразу» и «сводка раз в день». В логи — только коды ошибок.
import type { Env } from '../env';
import type { EntryRow } from './entries';
import { notifyEpisode, tg } from './telegram';
import { TZ } from './history';
import { tzOffset } from '../../shared/timezone';
import { inQuiet, readNotifyPrefs } from '../../shared/notices';

export const MAX_ATTEMPTS = 3;
export const BATCH = 300;
export const PER_USER_INSTANT = 10;
const STALE_PENDING = 3 * 86400;
const KEEP_DONE = 30 * 86400;

export const backoff = (attempts: number) => 600 * 2 ** Math.max(0, attempts - 1); // 10, 20 минут
export const localHour = (t: number, off = TZ) => new Date((t + off) * 1000).getUTCHours();
export const localDay = (t: number, off = TZ) => new Date((t + off) * 1000).toISOString().slice(0, 10);

export type SendOutcome = { ok: true } | { ok: false; fatal: boolean; code: number };
/** Ответ Telegram → исход. 403 (бот заблокирован) и 400 (чат не найден) не повторяем. */
export function classify(r: any): SendOutcome {
  if (r?.ok) return { ok: true };
  const code = Number(r?.error_code) || 0;
  return { ok: false, fatal: code === 403 || code === 400, code };
}

export interface QueueRow extends EntryRow {
  user_id: number; q_episode: number; attempts: number; tg_chat_id: number | null; notify_episodes: number;
  notify_mode: string; notify_hour: number; notify_digest_day: string | null; has_entry: number; hidden: number; tz?: string | null; notify_prefs?: string | null;
}

/** Почему уведомление больше не нужно; null — отправлять. */
export function skipReason(r: QueueRow): string | null {
  if (!r.tg_chat_id) return 'telegram';
  if (!r.notify_episodes) return 'disabled';
  if (!r.has_entry || !r.notify || !['watching', 'planned', 'paused'].includes(r.status)) return 'entry';
  if (r.hidden) return 'hidden';
  if (r.episode >= r.q_episode) return 'watched';
  return null;
}

/** Решение по пользователю в этом запуске: отправить сейчас по одной, сводкой или подождать. Час сводки — в поясе пользователя. */
export function plan(mode: string, hour: number, digestDay: string | null, t: number, off = TZ): 'instant' | 'digest' | 'wait' {
  if (mode !== 'daily') return 'instant';
  return localHour(t, off) === hour && digestDay !== localDay(t, off) ? 'digest' : 'wait';
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function digestText(items: { title: string; episode: number }[]) {
  const lines = items.slice(0, 15).map((i) => `• <b>${esc(i.title)}</b> — ${i.episode}-я серия`);
  const more = items.length > 15 ? `\nи ещё ${items.length - 15}` : '';
  return `<b>Новые серии за день</b>\n\n${lines.join('\n')}${more}`;
}

/** Ставит серии в очередь; повтор той же серии игнорируется. */
export async function enqueue(env: Env, items: { userId: number; animeId: number; episode: number }[], t: number) {
  const st = items.map((i) => env.DB.prepare(
    "INSERT OR IGNORE INTO notify_queue (user_id, anime_id, episode, state, attempts, next_at, created_at) VALUES (?, ?, ?, 'pending', 0, ?, ?)",
  ).bind(i.userId, i.animeId, i.episode, t, t));
  for (let i = 0; i < st.length; i += 100) await env.DB.batch(st.slice(i, i + 100));
}

const done = (env: Env, r: { user_id: number; anime_id: number; q_episode: number }, state: string, t: number, code: number | null = null) =>
  env.DB.prepare('UPDATE notify_queue SET state = ?, error_code = ?, done_at = ? WHERE user_id = ? AND anime_id = ? AND episode = ?')
    .bind(state, code, t, r.user_id, r.anime_id, r.q_episode);

function failure(env: Env, r: QueueRow, out: Extract<SendOutcome, { ok: false }>, t: number) {
  const attempts = r.attempts + 1;
  console.warn('notify: telegram error', out.code || 'network', attempts);
  if (out.fatal || attempts >= MAX_ATTEMPTS) return env.DB.prepare('UPDATE notify_queue SET state = ?, attempts = ?, error_code = ?, done_at = ? WHERE user_id = ? AND anime_id = ? AND episode = ?')
    .bind('failed', attempts, out.code, t, r.user_id, r.anime_id, r.q_episode);
  return env.DB.prepare('UPDATE notify_queue SET attempts = ?, error_code = ?, next_at = ? WHERE user_id = ? AND anime_id = ? AND episode = ?')
    .bind(attempts, out.code, t + backoff(attempts), r.user_id, r.anime_id, r.q_episode);
}

async function send(fn: () => Promise<any>): Promise<SendOutcome> {
  try { return classify(await fn()); } catch { return { ok: false, fatal: false, code: 0 }; }
}

/** Отправляет созревшие уведомления. Вызывается из cron каждые 30 минут. */
export async function deliver(env: Env, t: number) {
  await env.DB.batch([
    env.DB.prepare("UPDATE notify_queue SET state = 'skipped', done_at = ? WHERE state = 'pending' AND created_at < ?").bind(t, t - STALE_PENDING),
    env.DB.prepare("DELETE FROM notify_queue WHERE state <> 'pending' AND done_at < ?").bind(t - KEEP_DONE),
  ]);
  if (!env.TELEGRAM_BOT_TOKEN) return { sent: 0, skipped: 0, failed: 0 };
  const rows = (await env.DB.prepare(
    `SELECT q.user_id, q.anime_id, q.episode AS q_episode, q.attempts, u.tg_chat_id, u.notify_episodes, u.notify_mode, u.notify_hour, u.notify_digest_day, u.tz, u.notify_prefs,
            e.status, e.episode, e.notify, e.title, e.url, e.poster, (e.anime_id IS NOT NULL) AS has_entry,
            EXISTS (SELECT 1 FROM dismissed d WHERE d.user_id = q.user_id AND d.anime_id = q.anime_id AND d.kind = 'calendar') AS hidden
     FROM notify_queue q JOIN users u ON u.id = q.user_id
     LEFT JOIN entries e ON e.user_id = q.user_id AND e.anime_id = q.anime_id
     WHERE q.state = 'pending' AND q.next_at <= ? ORDER BY q.user_id, q.created_at LIMIT ?`,
  ).bind(t, BATCH).all<QueueRow>()).results;
  const stats = { sent: 0, skipped: 0, failed: 0 };
  const byUser = new Map<number, QueueRow[]>();
  const updates: D1PreparedStatement[] = [];
  for (const r of rows) {
    if (skipReason(r)) { updates.push(done(env, r, 'skipped', t)); stats.skipped++; continue; }
    byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  }
  for (const [userId, list] of byUser) {
    const u = list[0];
    const off = tzOffset(u.tz ?? null, t);
    // Тихие часы: в Telegram ничего не шлём, очередь подождёт до утра
    if (inQuiet(readNotifyPrefs(u.notify_prefs).quiet, localHour(t, off))) continue;
    const how = plan(u.notify_mode, u.notify_hour, u.notify_digest_day, t, off);
    if (how === 'wait') continue;
    if (how === 'digest') {
      const out = await send(() => tg(env, 'sendMessage', {
        chat_id: u.tg_chat_id, text: digestText(list.map((r) => ({ title: r.title, episode: r.q_episode }))), parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: 'Календарь на сайте', url: `${env.SITE_URL.replace(/\/$/, '')}/calendar` }]] },
      }));
      if (out.ok) {
        updates.push(...list.map((r) => done(env, r, 'sent', t)), env.DB.prepare('UPDATE users SET notify_digest_day = ? WHERE id = ?').bind(localDay(t, off), userId));
        stats.sent += list.length;
      } else { updates.push(...list.map((r) => failure(env, r, out, t))); stats.failed += list.length; }
      continue;
    }
    const now = list.slice(0, PER_USER_INSTANT);
    for (let i = 0; i < now.length; i++) {
      const r = now[i];
      const out = await send(() => notifyEpisode(env, r.tg_chat_id!, r, { episode: r.q_episode }));
      if (out.ok) { updates.push(done(env, r, 'sent', t)); stats.sent++; continue; }
      updates.push(failure(env, r, out, t)); stats.failed++;
      // Бот заблокирован или чат удалён: остальным тоже не дойти
      if (out.fatal) { for (const rest of list.slice(i + 1)) updates.push(done(env, rest, 'failed', t, out.code)); stats.failed += list.length - i - 1; break; }
    }
  }
  for (let i = 0; i < updates.length; i += 100) await env.DB.batch(updates.slice(i, i + 100));
  return stats;
}
