// BACKEND-004: рекомендации. Личные сигналы + огрублённые агрегаты только от согласившихся пользователей.
import type { Env } from '../env';
import type { AnimeCard } from '../../shared/types';
import type { PersonalRecommendation } from '../../shared/personal';
import type { PlatformRecommendation, RecommendationSignal } from '../../shared/platform';
import { BANNED_GENRES } from './yani';

/** Меньше этого числа разных людей — сигнал не используется (нет малых выборок). */
export const COMMUNITY_MIN = 5;
export const LIKED_SCORE = 8;
export const band = (n: number) => (n >= 25 ? '25+' : n >= 10 ? '10+' : '5+');

export interface CommunityRow {
  anime_id: number; n: number; title: string | null; url: string | null; poster: string | null;
  genres: string | null; kind: string | null; year: number | null; episodes_total: number | null; episodes_aired: number | null;
}

/**
 * Тайтлы, высоко оценённые людьми, которые так же высоко оценили что-то из моих любимых.
 * Только открытые профили с включённым сравнением вкусов, не скрытые модератором, без блокировок в обе стороны.
 * Наружу уходит лишь число людей (огрублённо), без имён и оценок.
 */
export async function communityRows(env: Env, userId: number): Promise<CommunityRow[]> {
  const r = await env.DB.prepare(
    `WITH seeds AS (SELECT anime_id FROM entries WHERE user_id = ?1 AND score >= ?3),
     peers AS (
       SELECT DISTINCT e.user_id FROM entries e
       JOIN seeds s ON s.anime_id = e.anime_id
       JOIN social_profiles p ON p.user_id = e.user_id AND p.enabled = 1 AND p.compare_taste = 1 AND p.moderated = 0
       WHERE e.user_id <> ?1 AND e.score >= ?3
         AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.blocker_id = ?1 AND b.target_id = e.user_id) OR (b.blocker_id = e.user_id AND b.target_id = ?1))
     )
     SELECT e.anime_id, COUNT(DISTINCT e.user_id) AS n, MAX(e.title) AS title, MAX(e.url) AS url, MAX(e.poster) AS poster,
            MAX(e.genres) AS genres, MAX(e.kind) AS kind, MAX(e.year) AS year, MAX(e.episodes_total) AS episodes_total, MAX(e.episodes_aired) AS episodes_aired
     FROM entries e JOIN peers ON peers.user_id = e.user_id
     WHERE e.score >= ?3 AND e.anime_id NOT IN (SELECT anime_id FROM entries WHERE user_id = ?1)
     GROUP BY e.anime_id HAVING COUNT(DISTINCT e.user_id) >= ?2
     ORDER BY n DESC, e.anime_id LIMIT 30`,
  ).bind(userId, COMMUNITY_MIN, LIKED_SCORE).all<CommunityRow>();
  return r.results;
}

function genresOf(json: string | null): string[] {
  try { const g: unknown = JSON.parse(json || '[]'); return Array.isArray(g) ? g.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
}

/** Карточка из данных трекера (это данные каталога, не личные). */
export function communityCard(r: CommunityRow): AnimeCard | null {
  if (!r.url || !r.title) return null;
  const genres = genresOf(r.genres);
  if (genres.some((g) => BANNED_GENRES.has(g))) return null;
  return {
    id: r.anime_id, url: r.url, title: r.title, poster: r.poster, year: r.year, kind: r.kind, kindAlias: null, status: null, statusAlias: null,
    rating: null, genres, episodes: r.episodes_total || r.episodes_aired ? { count: r.episodes_total || 0, aired: r.episodes_aired || 0, next: null, prev: null } : null,
  };
}

const personalSignal = (p: PersonalRecommendation): RecommendationSignal => (p.reason.startsWith('Твои любимые жанры') ? 'genres' : 'rating');

/** Смешивает: до 4 общих рекомендаций на чётных местах, остальное — личные; без повторов и исключённых. */
export function mergeRecommendations(personal: PersonalRecommendation[], community: CommunityRow[], excluded: ReadonlySet<number>, limit = 12): PlatformRecommendation[] {
  const byId = new Map(personal.map((p) => [p.anime.id, p]));
  const shared: PlatformRecommendation[] = [];
  for (const r of community) {
    if (shared.length >= 4 || excluded.has(r.anime_id) || r.n < COMMUNITY_MIN) continue;
    const mine = byId.get(r.anime_id);
    const card = mine?.anime ?? communityCard(r);
    if (!card) continue;
    const reason = `Высоко оценили ${band(r.n)} зрителей с похожим вкусом`;
    shared.push({ anime: card, reason: mine ? `${reason}. ${mine.reason}` : reason, signals: mine ? ['community', personalSignal(mine)] : ['community'] });
  }
  const used = new Set(shared.map((s) => s.anime.id));
  const own = personal.filter((p) => !used.has(p.anime.id) && !excluded.has(p.anime.id)).map((p) => ({ ...p, signals: [personalSignal(p)] }));
  const out: PlatformRecommendation[] = [];
  while (out.length < limit && (shared.length || own.length)) {
    const takeShared = out.length % 2 === 0 ? shared.length > 0 : own.length === 0;
    out.push((takeShared ? shared.shift() : own.shift())!);
  }
  return out;
}
