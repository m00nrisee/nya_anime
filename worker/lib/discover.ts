// Знакомство с аниме (п. 18–23): гид по сезону с голосами, время франшизы, «друзья смотрят», совместимость вкусов.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import type { AnimeCard } from '../../shared/types';
import { readListPrefs } from '../../shared/community';
import { currentUser, requireUser } from './auth';
import { limitAction } from './auth-limit';
import { HttpError, bad, body, json, notFound, now, type Router } from './http';
import { catalog, getAnime } from './yani';
import franchises from '../data/franchises.json';

const DAY = 86400;
export const SEASON_LABEL = ['Зима', 'Весна', 'Лето', 'Осень'];

/** Текущий сезон по дате (UTC+5, как расписание): январь–март — зима, апрель–июнь — весна, июль–сентябрь — лето, октябрь–декабрь — осень. */
export function seasonOf(t: number) {
  const d = new Date((t + 5 * 3600) * 1000);
  return { year: d.getUTCFullYear(), season: Math.floor(d.getUTCMonth() / 3) + 1 };
}
export const seasonKey = (y: number, s: number) => `${y}-${s}`;
export function shiftSeason(y: number, s: number, by: number) {
  const i = y * 4 + (s - 1) + by;
  return { year: Math.floor(i / 4), season: (i % 4) + 1 };
}

/** Совместимость вкусов в процентах, округлённая до 10 — чтобы по ней нельзя было вычислить чужие оценки. */
export function tastePercent(diff: number) {
  const p = Math.max(0, Math.min(100, (1 - diff / 9) * 100));
  return Math.round(p / 10) * 10;
}

async function seasonItems(y: number, s: number): Promise<AnimeCard[]> {
  const out = new Map<number, AnimeCard>();
  for (const offset of [0, 100]) {
    const p = new URLSearchParams({ sort: 'views', sort_forward: 'false', from_year: String(y), to_year: String(y), limit: '100', offset: String(offset) });
    const page = await catalog(p).catch(() => [] as AnimeCard[]);
    for (const a of page) if (a.seasonNo === s && !out.has(a.id)) out.set(a.id, a);
    if (page.length < 100) break;
  }
  return [...out.values()];
}

type Fr = { key: string; title: string; parts: { id: number; url: string; title: string; kind: string | null }[] };

export function registerDiscover(router: Router<Ctx>) {
  /** Гид по сезону: тайтлы сезона по популярности и голоса сообщества «буду смотреть». */
  router.get('/api/season', async (req, { env, url }) => {
    const cur = seasonOf(now());
    const y = Number(url.searchParams.get('y') || cur.year), s = Number(url.searchParams.get('s') || cur.season);
    if (!Number.isInteger(y) || y < 1990 || y > cur.year + 2 || !Number.isInteger(s) || s < 1 || s > 4) throw bad('Неизвестный сезон');
    const key = seasonKey(y, s);
    const u = await currentUser(req, env);
    const [items, votes, mine, list] = await Promise.all([
      seasonItems(y, s),
      env.DB.prepare('SELECT anime_id, COUNT(*) AS n FROM season_votes WHERE season = ? GROUP BY anime_id').bind(key).all<{ anime_id: number; n: number }>(),
      u ? env.DB.prepare('SELECT anime_id FROM season_votes WHERE user_id = ? AND season = ?').bind(u.id, key).all<{ anime_id: number }>() : Promise.resolve({ results: [] as { anime_id: number }[] }),
      u ? env.DB.prepare('SELECT anime_id, status FROM entries WHERE user_id = ?').bind(u.id).all<{ anime_id: number; status: string }>() : Promise.resolve({ results: [] as { anime_id: number; status: string }[] }),
    ]);
    const v = new Map(votes.results.map((r) => [r.anime_id, r.n]));
    const my = new Set(mine.results.map((r) => r.anime_id));
    const st = new Map(list.results.map((r) => [r.anime_id, r.status]));
    const rows = items.map((a, i) => ({ ...a, votes: v.get(a.id) ?? 0, voted: my.has(a.id), mine: st.get(a.id) ?? null, rank: i }));
    rows.sort((a, b) => b.votes - a.votes || a.rank - b.rank);
    const prev = shiftSeason(y, s, -1), next = shiftSeason(y, s, 1);
    return json({
      year: y, season: s, key, label: `${SEASON_LABEL[s - 1]} ${y}`, current: y === cur.year && s === cur.season,
      prev: { ...prev, label: `${SEASON_LABEL[prev.season - 1]} ${prev.year}` },
      next: next.year <= cur.year + 1 ? { ...next, label: `${SEASON_LABEL[next.season - 1]} ${next.year}` } : null,
      items: rows.map(({ rank: _r, ...x }) => x),
    });
  });

  router.put('/api/season/vote', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ animeId?: unknown; season?: unknown; on?: unknown }>(req);
    const id = typeof b.animeId === 'number' && Number.isSafeInteger(b.animeId) && b.animeId > 0 ? b.animeId : null;
    const m = typeof b.season === 'string' ? /^(\d{4})-([1-4])$/.exec(b.season) : null;
    if (!id || !m || typeof b.on !== 'boolean') throw bad('animeId, season, on');
    const cur = seasonOf(now());
    if (Number(m[1]) < cur.year - 1 || Number(m[1]) > cur.year + 1) throw bad('За этот сезон голосовать нельзя');
    await limitAction(env, 'season:' + u.id, 200, 3600, 'Слишком много голосов подряд: попробуй позже');
    if (b.on) {
      const a = await getAnime(id).catch(() => null);
      if (!a || !a.year || a.year !== Number(m[1])) throw notFound('Тайтл не из этого сезона');
      await env.DB.prepare('INSERT INTO season_votes (user_id, anime_id, season, at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, anime_id) DO UPDATE SET season = excluded.season, at = excluded.at').bind(u.id, id, b.season, now()).run();
    } else await env.DB.prepare('DELETE FROM season_votes WHERE user_id = ? AND anime_id = ?').bind(u.id, id).run();
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM season_votes WHERE anime_id = ? AND season = ?').bind(id, b.season).first<{ n: number }>();
    return json({ votes: n?.n ?? 0, voted: b.on });
  });

  /** Время франшизы: серии и длительность каждой части (из карточек Yummy, с их кэшем). */
  router.get('/api/franchises/:key/time', async (req, { env }, { key }) => {
    const f = (franchises as Fr[]).find((x) => x.key === key);
    if (!f) throw notFound('Франшиза не найдена');
    const parts: { id: number; episodes: number; minutes: number }[] = [];
    const queue = [...f.parts.slice(0, 80)];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const a = await getAnime(p.id).catch(() => null);
        const eps = a ? (a.statusAlias === 'released' ? a.episodes?.count || a.episodes?.aired || 0 : a.episodes?.aired || 0) || (a.kindAlias === 'movie' ? 1 : 0) : 0;
        parts.push({ id: p.id, episodes: eps, minutes: a?.durationMin ?? (a?.kindAlias === 'movie' ? 100 : 24) });
      }
    }));
    const u = await currentUser(req, env);
    const mine: Record<number, { status: string; episode: number }> = {};
    if (u && parts.length) {
      const ids = parts.map((p) => p.id);
      for (const r of (await env.DB.prepare(`SELECT anime_id, status, episode FROM entries WHERE user_id = ? AND anime_id IN (${ids.map(() => '?').join(',')})`).bind(u.id, ...ids).all<{ anime_id: number; status: string; episode: number }>()).results) mine[r.anime_id] = { status: r.status, episode: r.episode };
    }
    const byId = new Map(parts.map((p) => [p.id, p]));
    return json({ parts: f.parts.slice(0, 80).map((p) => ({ id: p.id, kind: p.kind, ...(byId.get(p.id) ?? { episodes: 0, minutes: 24 }), mine: mine[p.id] ?? null })) });
  });

  /** «Друзья смотрят»: последние отметки взаимных друзей за двое суток, если их списки открыты друзьям. */
  router.get('/api/social/friends-watching', async (req, { env }) => {
    const u = await requireUser(req, env);
    const t = now();
    const rows = (await env.DB.prepare(`SELECT p.user_id, p.handle, p.display_name, p.avatar, p.badge, p.list_prefs, w.anime_id, MAX(w.episode) AS episode, MAX(w.at) AS at, e.title, e.url, e.poster, e.status
      FROM social_follows f
      JOIN social_follows r ON r.follower_id = f.target_id AND r.target_id = f.follower_id
      JOIN social_profiles p ON p.user_id = f.target_id AND p.enabled = 1 AND p.moderated = 0 AND p.lists_audience IN ('all', 'auth', 'mutual')
      JOIN watch_log w ON w.user_id = f.target_id AND w.at > ?2 AND w.filler_skipped = 0
      JOIN entries e ON e.user_id = w.user_id AND e.anime_id = w.anime_id
      WHERE f.follower_id = ?1 AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.blocker_id = ?1 AND b.target_id = f.target_id) OR (b.blocker_id = f.target_id AND b.target_id = ?1))
      GROUP BY w.user_id, w.anime_id ORDER BY at DESC LIMIT 60`).bind(u.id, t - 2 * DAY).all<any>()).results;
    const seen = new Set<number>();
    const items = rows.filter((r) => {
      if (readListPrefs(r.list_prefs).hidden.includes(r.status)) return false;
      if (seen.has(r.user_id)) return false; // по одному — самому свежему — тайтлу на друга
      seen.add(r.user_id);
      return true;
    }).slice(0, 12).map((r) => ({
      friend: { handle: r.handle, displayName: r.display_name, avatar: r.avatar ?? null, badge: r.badge ?? null },
      anime: { id: r.anime_id, url: r.url, title: r.title, poster: r.poster },
      episode: r.episode, at: r.at,
    }));
    return json({ items });
  });

  /** Похожий вкус: люди, разрешившие сравнение, у кого ≥10 общих оценённых тайтлов. Процент округлён до 10. */
  router.get('/api/social/taste-matches', async (req, { env }) => {
    const u = await requireUser(req, env);
    const self = await env.DB.prepare('SELECT enabled, moderated, compare_taste FROM social_profiles WHERE user_id = ?').bind(u.id).first<{ enabled: number; moderated: number; compare_taste: number }>();
    if (!self?.enabled || self.moderated || !self.compare_taste) throw new HttpError(403, 'Включи в профиле «Сравнение вкусов», чтобы искать людей с похожим вкусом');
    await limitAction(env, 'taste-matches:' + u.id, 20, DAY, 'Поиск похожих по вкусу — не чаще 20 раз в сутки');
    const rows = (await env.DB.prepare(`SELECT p.handle, p.display_name, p.avatar, p.badge, COUNT(*) AS shared, AVG(ABS(a.score - b.score)) AS diff
      FROM entries a JOIN entries b ON b.anime_id = a.anime_id AND b.user_id <> a.user_id
      JOIN social_profiles p ON p.user_id = b.user_id AND p.enabled = 1 AND p.moderated = 0 AND p.compare_taste = 1
      WHERE a.user_id = ?1 AND a.score BETWEEN 1 AND 10 AND b.score BETWEEN 1 AND 10
        AND NOT EXISTS (SELECT 1 FROM social_blocks k WHERE (k.blocker_id = ?1 AND k.target_id = b.user_id) OR (k.blocker_id = b.user_id AND k.target_id = ?1))
      GROUP BY b.user_id HAVING COUNT(*) >= 10 ORDER BY diff ASC, shared DESC LIMIT 30`).bind(u.id).all<any>()).results;
    return json({ items: rows.map((r) => ({ handle: r.handle, displayName: r.display_name, avatar: r.avatar ?? null, badge: r.badge ?? null, percent: tastePercent(r.diff), shared: r.shared < 20 ? '10–19' : r.shared < 50 ? '20–49' : '50+' })) });
  });
}
