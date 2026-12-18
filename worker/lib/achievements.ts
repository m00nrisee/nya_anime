// Расчёт метрик достижений из базы. Описания и ступени — shared/achievements.ts.
import type { Env } from '../env';
import { dayRuns, evaluate, type AchievementMetrics, type AchievementSummary } from '../../shared/achievements';
import { TZ } from './history';

const DAY = 86400;
const MOVIE = /п\/ф|фильм|movie/i;

export interface EntryFacts { status: string; episode: number; score: number | null; episodes_total: number | null; kind: string | null; year: number | null; genres: string | null }

/** Метрики, которые считаются по записям трекера. */
export function entryMetrics(rows: readonly EntryFacts[]) {
  let finisher = 0, episodes = 0, longrun = 0, movies = 0, classic = 0, critic = 0;
  const genres = new Set<string>();
  for (const r of rows) {
    episodes += Math.max(0, r.episode || 0);
    if (r.score && r.score >= 1 && r.score <= 10) critic++;
    if (r.status !== 'completed') continue;
    finisher++;
    if ((r.episodes_total ?? 0) >= 100) longrun++;
    if (r.kind && MOVIE.test(r.kind)) movies++;
    if (r.year && r.year < 2000) classic++;
    try { for (const g of JSON.parse(r.genres || '[]')) if (typeof g === 'string') genres.add(g); } catch { /* битый JSON не считаем */ }
  }
  return { finisher, episodes, longrun, movies, classic, critic, genres: genres.size };
}

export async function achievementsFor(env: Env, userId: number): Promise<AchievementSummary> {
  const [entries, log, days, people] = await Promise.all([
    env.DB.prepare('SELECT status, episode, score, episodes_total, kind, year, genres FROM entries WHERE user_id = ?').bind(userId).all<EntryFacts>(),
    env.DB.prepare(`SELECT SUM(CASE WHEN (at + ${TZ}) % ${DAY} < 18000 AND filler_skipped = 0 THEN 1 ELSE 0 END) AS owl, SUM(filler_skipped) AS skipper FROM watch_log WHERE user_id = ?`).bind(userId).first<{ owl: number | null; skipper: number | null }>(),
    env.DB.prepare(`SELECT (at + ${TZ}) / ${DAY} AS d, COUNT(*) AS n FROM watch_log WHERE user_id = ? AND filler_skipped = 0 GROUP BY d`).bind(userId).all<{ d: number; n: number }>(),
    env.DB.prepare(`SELECT
        (SELECT COUNT(*) FROM comments WHERE user_id = ?1 AND state = 'visible') AS voice,
        (SELECT COALESCE(SUM(likes), 0) FROM comments WHERE user_id = ?1 AND state = 'visible') AS liked,
        (SELECT COUNT(*) FROM social_follows WHERE target_id = ?1) AS followers,
        (SELECT COUNT(*) FROM collections WHERE user_id = ?1) AS curator`).bind(userId).first<{ voice: number; liked: number; followers: number; curator: number }>(),
  ]);
  const runs = dayRuns(days.results);
  const metrics: AchievementMetrics = {
    ...entryMetrics(entries.results),
    owl: log?.owl ?? 0, skipper: log?.skipper ?? 0,
    streak: runs.streak, binge: runs.binge,
    voice: people?.voice ?? 0, liked: people?.liked ?? 0, followers: people?.followers ?? 0, curator: people?.curator ?? 0,
  };
  return evaluate(metrics);
}
