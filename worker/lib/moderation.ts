// Модерация: временные блокировки, фильтр слов, журнал действий, ограничения для новых аккаунтов.
import type { Env } from '../env';
import { HttpError, now } from './http';
import { limitAction } from './auth-limit';

// ---------- Фильтр слов ----------

const STOP_TTL = 60;
export const STOP_MAX = 500;
export const STOP_LEN = 40;
let stop: { db: unknown; at: number; re: RegExp | null } = { db: null, at: 0, re: null };

/** Сравниваем без регистра, «ё» как «е», без невидимых символов. */
export const normWord = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Слово ловится в начале слова текста, поэтому «спам» ловит и «спамер», но не «отспам». */
export function buildStopRe(words: string[]) {
  const list = words.map(normWord).filter(Boolean);
  return list.length ? new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${list.map(esc).join('|')})`, 'u') : null;
}

/** Список слов кэшируется в изоляте на минуту; изменения в админке сбрасывают кэш. */
export async function loadStopWords(env: Env) {
  if (stop.db === env.DB && now() - stop.at < STOP_TTL) return;
  try {
    const rows = (await env.DB.prepare('SELECT word FROM stop_words LIMIT ?').bind(STOP_MAX).all<{ word: string }>()).results;
    stop = { db: env.DB, at: now(), re: buildStopRe(rows.map((r) => r.word)) };
  } catch {
    // До применения миграции таблицы нет — фильтр просто не работает
    stop = { db: env.DB, at: now(), re: null };
  }
}
export const resetStopWords = () => { stop = { db: null, at: 0, re: null }; };

/** Проверка текста публикации. Вызывается из cleanBody. */
export function assertClean(text: string) {
  if (stop.re && stop.re.test(normWord(text))) throw new HttpError(400, 'В тексте есть слово из списка запрещённых — исправь и отправь снова');
}

// ---------- Блокировки ----------

export async function banOf(env: Env, userId: number) {
  const r = await env.DB.prepare('SELECT banned_until, ban_reason FROM users WHERE id = ?').bind(userId).first<{ banned_until: number | null; ban_reason: string | null }>().catch(() => null);
  return r?.banned_until && r.banned_until > now() ? { until: r.banned_until, reason: r.ban_reason } : null;
}

const fmtDate = (t: number) => new Date(t * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' });

/** Публиковать нельзя, пока действует блокировка. Трекер, настройки и чтение остаются. */
export async function assertCanWrite(env: Env, userId: number) {
  const b = await banOf(env, userId);
  if (b) throw new HttpError(403, `Публикации ограничены до ${fmtDate(b.until)}${b.reason ? `: ${b.reason}` : ''}`);
}

/** Первые сутки после регистрации — не больше 30 публикаций в час (защита от спам-аккаунтов). */
export const NEWBIE_AGE = 86400;
export const NEWBIE_MAX = 30;
export async function newbieLimit(env: Env, userId: number, age: number) {
  if (age < NEWBIE_AGE) await limitAction(env, 'newbie:' + userId, NEWBIE_MAX, 3600, 'В первые сутки после регистрации можно публиковать не больше 30 раз в час');
}

// ---------- Журнал ----------

export async function logMod(env: Env, adminId: number, action: string, target: string, note = '') {
  await env.DB.prepare('INSERT INTO mod_log (admin_id, action, target, note, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(adminId, action.slice(0, 40), target.slice(0, 120), note.slice(0, 300) || null, now()).run()
    .catch(() => console.warn('mod log failed'));
}
