// Расчёт метрик достижений из базы. Описания и ступени — shared/achievements.ts.
import type { Env } from '../env';
import { ACH_VERSION, dayRuns, evaluate, type AchievementMetrics, type AchievementSummary } from '../../shared/achievements';
import { tzOffset } from '../../shared/timezone';
import { pushNotice } from './notices';
import { checkSecrets } from './fun';

const DAY = 86400;
const MOVIE = /п\/ф|фильм|movie/i;
/** Формат тайтла по полю kind из каталога: сериал, фильм, OVA, ONA, спешл. */
function format(kind: string | null): string | null {
  if (!kind) return null;
  const k = kind.toLowerCase();
  if (MOVIE.test(k)) return 'movie';
  if (k.includes('ova')) return 'ova';
  if (k.includes('ona')) return 'ona';
  if (k.includes('спешл') || k.includes('special')) return 'special';
  if (k.includes('тв') || k.includes('tv') || k.includes('сериал')) return 'tv';
  return null;
}

export interface EntryFacts { status: string; episode: number; score: number | null; episodes_total: number | null; episodes_aired?: number | null; kind: string | null; year: number | null; genres: string | null; duration_min?: number | null; favorite_at?: number | null }

/** Метрики, которые считаются по записям трекера. year — текущий год в поясе пользователя. */
export function entryMetrics(rows: readonly EntryFacts[], year = new Date().getUTCFullYear()) {
  let finisher = 0, episodes = 0, longrun = 0, movies = 0, classic = 0, critic = 0, shorts = 0, season = 0, ongoing = 0, planner = 0, minutes = 0, favorites = 0;
  const genres = new Set<string>(), decades = new Set<number>();
  const perFormat: Record<string, number> = { tv: 0, movie: 0, ova: 0, ona: 0, special: 0 };
  for (const r of rows) {
    const ep = Math.max(0, r.episode || 0);
    episodes += ep;
    // Время: серии × длительность (если неизвестна — 24 минуты, у фильма — 100)
    minutes += ep * (r.duration_min && r.duration_min > 0 ? Math.min(r.duration_min, 300) : r.kind && MOVIE.test(r.kind) ? 100 : 24);
    if (r.favorite_at) favorites++;
    if (r.score && r.score >= 1 && r.score <= 10) critic++;
    if (r.status === 'planned') planner++;
    // Онгоинг: смотрю, а вышли ещё не все серии
    if (r.status === 'watching' && r.episodes_total && r.episodes_aired !== null && r.episodes_aired !== undefined && r.episodes_aired < r.episodes_total) ongoing++;
    if (r.status !== 'completed') continue;
    finisher++;
    if ((r.episodes_total ?? 0) >= 100) longrun++;
    if (r.episodes_total && r.episodes_total <= 13 && !(r.kind && MOVIE.test(r.kind))) shorts++;
    if (r.kind && MOVIE.test(r.kind)) movies++;
    if (r.year && r.year < 2000) classic++;
    if (r.year === year) season++;
    if (r.year && r.year > 1900) decades.add(Math.floor(r.year / 10));
    const f = format(r.kind);
    if (f) perFormat[f]++;
    try { for (const g of JSON.parse(r.genres || '[]')) if (typeof g === 'string') genres.add(g); } catch { /* битый JSON не считаем */ }
  }
  // «Все форматы» — сколько тайтлов набрано в самом редком из пяти форматов
  const formats = Math.min(...Object.values(perFormat));
  return { finisher, episodes, longrun, movies, classic, critic, genres: genres.size, shorts, season, ongoing, planner, formats, decades: decades.size, hours: Math.floor(minutes / 60), favorites };
}

export async function achievementsFor(env: Env, userId: number): Promise<AchievementSummary> {
  const owner = await env.DB.prepare('SELECT tz, created_at FROM users WHERE id = ?').bind(userId).first<{ tz: string | null; created_at: number | null }>();
  const off = tzOffset(owner?.tz ?? null);
  const year = new Date((Math.floor(Date.now() / 1000) + off) * 1000).getUTCFullYear();
  const [entries, log, days, people] = await Promise.all([
    env.DB.prepare('SELECT status, episode, score, episodes_total, episodes_aired, kind, year, genres, duration_min, favorite_at FROM entries WHERE user_id = ?').bind(userId).all<EntryFacts>(),
    // Время суток и день недели — в поясе пользователя; 1 января 1970 — четверг, поэтому (день + 4) % 7: 0 — воскресенье
    env.DB.prepare(`SELECT
        SUM(CASE WHEN (at + ?2) % ${DAY} < 18000 AND filler_skipped = 0 THEN 1 ELSE 0 END) AS owl,
        SUM(CASE WHEN (at + ?2) % ${DAY} >= 18000 AND (at + ?2) % ${DAY} < 32400 AND filler_skipped = 0 THEN 1 ELSE 0 END) AS early,
        SUM(CASE WHEN ((at + ?2) / ${DAY} + 4) % 7 IN (0, 6) AND filler_skipped = 0 THEN 1 ELSE 0 END) AS weekend,
        SUM(filler_skipped) AS skipper
      FROM watch_log WHERE user_id = ?1`).bind(userId, off).first<{ owl: number | null; early: number | null; weekend: number | null; skipper: number | null }>(),
    env.DB.prepare(`SELECT (at + ?2) / ${DAY} AS d, COUNT(*) AS n FROM watch_log WHERE user_id = ?1 AND filler_skipped = 0 GROUP BY d`).bind(userId, off).all<{ d: number; n: number }>(),
    env.DB.prepare(`SELECT
        (SELECT COUNT(*) FROM comments WHERE user_id = ?1 AND state = 'visible') AS voice,
        (SELECT COUNT(*) FROM comments WHERE user_id = ?1 AND state = 'visible' AND parent_id IS NOT NULL AND reply_to IS NOT NULL AND reply_to <> ?1) AS mentor,
        (SELECT COALESCE(SUM(likes), 0) FROM comments WHERE user_id = ?1 AND state = 'visible') AS liked,
        (SELECT COUNT(*) FROM social_follows f JOIN social_follows b ON b.follower_id = f.target_id AND b.target_id = f.follower_id WHERE f.follower_id = ?1) AS followers,
        (SELECT COUNT(*) FROM collections WHERE user_id = ?1) AS curator,
        (SELECT COUNT(*) FROM posts WHERE user_id = ?1 AND state = 'visible') AS author,
        (SELECT COUNT(*) FROM fav_only WHERE user_id = ?1) AS favOnly`).bind(userId).first<{ voice: number; mentor: number; liked: number; followers: number; curator: number; author: number; favOnly: number }>(),
  ]);
  const runs = dayRuns(days.results);
  const em = entryMetrics(entries.results, year);
  const metrics: AchievementMetrics = {
    ...em,
    owl: log?.owl ?? 0, early: log?.early ?? 0, weekend: log?.weekend ?? 0, skipper: log?.skipper ?? 0,
    streak: runs.streak, binge: runs.binge, loyal: days.results.length,
    voice: people?.voice ?? 0, mentor: people?.mentor ?? 0, liked: people?.liked ?? 0, followers: people?.followers ?? 0, curator: people?.curator ?? 0,
    author: people?.author ?? 0,
    favorites: em.favorites + (people?.favOnly ?? 0),
    veteran: owner?.created_at ? Math.floor((Date.now() / 1000 - owner.created_at) / DAY) : 0,
  };
  return evaluate(metrics);
}

/** Новые ступени достижений → уведомления. Проверяем не чаще раза в 10 минут; первый расчёт только запоминается. */
export async function checkAchievements(env: Env, userId: number) {
  const t = Math.floor(Date.now() / 1000);
  const u = await env.DB.prepare('SELECT ach_state, ach_checked_at FROM users WHERE id = ?').bind(userId).first<{ ach_state: string | null; ach_checked_at: number | null }>();
  if (!u || (u.ach_checked_at && t - u.ach_checked_at < 600)) return;
  const s = await achievementsFor(env, userId);
  const now: Record<string, number> = { ...Object.fromEntries(s.items.map((i) => [i.id, i.tier])), _v: ACH_VERSION };
  let prev: Record<string, number> | null = null;
  try { prev = u.ach_state ? JSON.parse(u.ach_state) : null; } catch { prev = null; }
  // Пороги сменились — запоминаем новое состояние молча, без лавины уведомлений
  if (prev && prev._v !== ACH_VERSION) prev = null;
  await env.DB.prepare('UPDATE users SET ach_state = ?, ach_checked_at = ? WHERE id = ?').bind(JSON.stringify(now), t, userId).run();
  // Секретные достижения проверяются с той же частотой
  await checkSecrets(env, userId).catch(() => undefined);
  if (!prev) return;
  for (const i of s.items) {
    if (i.tier > (prev[i.id] ?? 0)) await pushNotice(env, { userId, kind: 'achievement', data: { achievement: { id: i.id, title: i.title, tier: i.tier } }, dedupe: `achievement:${i.id}:${i.tier}` });
  }
}
