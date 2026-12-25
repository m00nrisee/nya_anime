// Расширенные данные публичного профиля: «о себе», аватар, подписчики, открытые списки, можно ли написать.
import type { Env } from '../env';
import type { ActivityDay, DmPolicy, ProfileExtra, ProfileListItem, ProfileLists, ProfileOverview } from '../../shared/community';
import { BANNED_GENRES } from './yani';
import { dayOf } from './history';
import { tzOffset } from '../../shared/timezone';
import type { Status } from '../../shared/types';
import { STATUS_ORDER } from '../../shared/types';
import { listsVisible, pair, policyAllows } from './community';
import { publicLinks, readLinks, readListPrefs, type LinkService, type ListSort, type ListsAudience } from '../../shared/community';
import { schedule } from './yani';
import type { ScheduleItem } from '../../shared/types';
import { ONLINE_WINDOW } from './presence';

const LIST_LIMIT = 30;

type P = { user_id: number; bio?: string | null; avatar?: string | null; show_lists?: number | null; show_stats?: number | null; dm_policy?: DmPolicy | null; lists_audience?: ListsAudience | null; list_prefs?: string | null; banner?: string | null; links?: string | null; show_online?: number | null; badge?: string | null };

const ORDER: Record<ListSort, string> = {
  updated: 'updated_at DESC',
  title: 'title COLLATE NOCASE ASC',
  progress: 'CAST(episode AS REAL) / NULLIF(episodes_total, 0) DESC, updated_at DESC',
  year: 'year DESC, updated_at DESC',
};

export async function profileExtra(env: Env, p: P, viewer: number | null, mayInteract: boolean): Promise<ProfileExtra> {
  const id = p.user_id;
  const [user, friends, comments, extraCounts] = await Promise.all([
    env.DB.prepare('SELECT u.created_at, u.last_seen_at, u.seen_day, u.seen_streak, u.seen_best, CASE WHEN u.tg_chat_id IS NOT NULL THEN u.tg_username END AS tg_username, (SELECT nickname FROM shiki_links s WHERE s.user_id = u.id) AS shiki_nick FROM users u WHERE u.id = ?').bind(id).first<{ created_at: number; last_seen_at: number | null; seen_day: string | null; seen_streak: number; seen_best: number; tg_username: string | null; shiki_nick: string | null }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM social_follows f JOIN social_follows b ON b.follower_id = f.target_id AND b.target_id = f.follower_id JOIN social_profiles s ON s.user_id = f.target_id WHERE f.follower_id = ? AND s.enabled = 1 AND s.moderated = 0').bind(id).first<{ n: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE user_id = ? AND state = 'visible'").bind(id).first<{ n: number }>(),
    env.DB.prepare("SELECT (SELECT COUNT(*) FROM posts WHERE user_id = ?1 AND state = 'visible') AS posts, (SELECT COUNT(*) FROM collections WHERE user_id = ?1 AND (is_public = 1 OR ?2 = 1)) AS collections").bind(id, viewer === id ? 1 : 0).first<{ posts: number; collections: number }>(),
  ]);
  const own = viewer === id;
  const mutual = !!viewer && !own && !!(await env.DB.prepare('SELECT EXISTS (SELECT 1 FROM social_follows WHERE follower_id = ?1 AND target_id = ?2) AND EXISTS (SELECT 1 FROM social_follows WHERE follower_id = ?2 AND target_id = ?1) AS m').bind(viewer, id).first<{ m: number }>())?.m;
  const prefs = readListPrefs(p.list_prefs);
  const audience: ListsAudience = p.lists_audience ?? (p.show_lists ? 'all' : 'none');
  const canSee = listsVisible(audience, { own, authed: !!viewer, mutual });
  // Скрытые владельцем статусы не видны другим; сам владелец видит всё
  const shown = (s: Status) => own || !prefs.hidden.includes(s);
  let lists: ProfileLists | null = null;
  if (canSee) {
    // Только статус, название и прогресс; оценки, причины и заметки остаются личными
    const [rows, favs, sched] = await Promise.all([
      env.DB.prepare(`SELECT * FROM (SELECT anime_id, url, title, poster, status, episode, episodes_total, year, ROW_NUMBER() OVER (PARTITION BY status ORDER BY ${ORDER[prefs.sort]}) AS rn FROM entries WHERE user_id = ?) WHERE rn <= ${LIST_LIMIT} ORDER BY rn`).bind(id).all<any>().then((r) => r.results),
      env.DB.prepare(`SELECT * FROM (
        SELECT anime_id, url, title, poster, status, episode, episodes_total, year, favorite_at AS fav FROM entries WHERE user_id = ?1 AND favorite_at IS NOT NULL
        UNION ALL SELECT anime_id, url, title, poster, NULL AS status, 0 AS episode, NULL AS episodes_total, year, created_at AS fav FROM fav_only WHERE user_id = ?1
      ) ORDER BY fav DESC LIMIT 60`).bind(id).all<any>().then((r) => r.results),
      schedule().catch(() => [] as ScheduleItem[]),
    ]);
    // Таймер до следующей серии — для тайтлов, которые сейчас выходят
    const nextOf = new Map(sched.filter((x) => x.next * 1000 > Date.now()).map((x) => [x.id, { at: x.next, episode: x.episode }]));
    const totals = (await env.DB.prepare('SELECT status, COUNT(*) AS n FROM entries WHERE user_id = ? GROUP BY status').bind(id).all<{ status: Status; n: number }>()).results;
    lists = { counts: {} };
    for (const t of totals) if (STATUS_ORDER.includes(t.status) && shown(t.status)) lists.counts[t.status] = t.n;
    for (const r of rows) {
      if (!STATUS_ORDER.includes(r.status) || !shown(r.status)) continue;
      const item: ProfileListItem = { id: r.anime_id, url: r.url, title: r.title, poster: r.poster, episode: r.episode, total: r.episodes_total, year: r.year ?? null, next: nextOf.get(r.anime_id) ?? null };
      (lists[r.status as Status] ??= []).push(item);
    }
    lists.favorites = favs.filter((r) => r.status === null || shown(r.status)).map((r) => ({ id: r.anime_id, url: r.url, title: r.title, poster: r.poster, episode: r.episode, total: r.episodes_total, year: r.year ?? null, next: nextOf.get(r.anime_id) ?? null }));
  }
  let canMessage = false;
  if (viewer && viewer !== id && mayInteract) {
    const [lo, hi] = pair(viewer, id);
    const r = await env.DB.prepare('SELECT EXISTS (SELECT 1 FROM dm_messages m JOIN dm_threads t ON t.id = m.thread_id WHERE t.user_lo = ?1 AND t.user_hi = ?2 AND m.sender_id = ?3) AS wrote').bind(lo, hi, id).first<{ wrote: number }>();
    canMessage = policyAllows(p.dm_policy ?? 'mutual', mutual, !!r?.wrote);
  }
  const overview = p.show_stats ? await profileOverview(env, id, canSee && prefs.favorites && shown('completed'), canSee) : null;
  const showOnline = own || p.show_online !== 0;
  const t = Math.floor(Date.now() / 1000);
  const links = publicLinks(readLinks(p.links));
  return {
    banner: p.banner ?? null,
    links,
    badge: p.badge === 'owner' ? 'owner' : null,
    verified: verifiedLinks(links, user?.tg_username ?? null, user?.shiki_nick ?? null),
    online: showOnline && user ? { online: !!user.last_seen_at && t - user.last_seen_at < ONLINE_WINDOW, lastSeen: user.last_seen_at, streak: user.seen_streak || 0, best: user.seen_best || 0 } : null,
    posts: extraCounts?.posts ?? 0,
    collections: extraCounts?.collections ?? 0,
    listPrefs: prefs,
    listsHidden: !canSee,
    overview,
    bio: p.bio ?? '',
    avatar: p.avatar ?? null,
    joinedAt: user?.created_at ?? null,
    friends: friends?.n ?? 0,
    comments: comments?.n ?? 0,
    lists,
    canMessage,
  };
}

const ACTIVITY_DAYS = 371; // 53 недели: вид «Год»

async function profileOverview(env: Env, id: number, withFavorites: boolean, withTitles: boolean): Promise<ProfileOverview> {
  const owner = await env.DB.prepare('SELECT tz FROM users WHERE id = ?').bind(id).first<{ tz: string | null }>();
  const TZ = tzOffset(owner?.tz ?? null);
  const since = Math.floor(Date.now() / 1000) - ACTIVITY_DAYS * 86400 - 86400;
  const [rows, days, total, yummy] = await Promise.all([
    env.DB.prepare('SELECT anime_id, url, title, poster, status, episode, episodes_total, score, genres, duration_min, kind, favorite_at FROM entries WHERE user_id = ?').bind(id).all<any>(),
    // По дням и тайтлам: число отмеченных серий и только реально просмотренное в плеере время. Отметка вручную времени не добавляет
    env.DB.prepare(`SELECT d, anime_id, SUM(n) AS n, SUM(m) AS m, SUM(s) AS s, (SELECT title FROM entries e WHERE e.user_id = ?1 AND e.anime_id = x.anime_id) AS title FROM (
        SELECT (at + ${TZ}) / 86400 AS d, anime_id, COUNT(*) AS n, SUM(CASE WHEN kodik_kind = 'played' THEN COALESCE(kodik_seconds, 0) ELSE 0 END) AS m, 0 AS s FROM watch_log WHERE user_id = ?1 AND at >= ?2 AND filler_skipped = 0 GROUP BY d, anime_id
        UNION ALL
        SELECT (updated_at / 1000 + ${TZ}) / 86400 AS d, anime_id, 0, 0, SUM(played_seconds) FROM kodik_watch_time WHERE user_id = ?1 AND updated_at >= ?2 * 1000 GROUP BY d, anime_id
      ) x GROUP BY d, anime_id`).bind(id, since).all<{ d: number; anime_id: number; n: number; m: number; s: number; title: string | null }>(),
    env.DB.prepare('SELECT COUNT(DISTINCT (at + ' + TZ + ') / 86400) AS n FROM watch_log WHERE user_id = ? AND filler_skipped = 0').bind(id).first<{ n: number }>(),
    // Перенесённая из Yummy Anime активность (до 180 дней)
    env.DB.prepare('SELECT day, n, sec FROM yummy_activity WHERE user_id = ? AND day >= ?').bind(id, dayOf(since, TZ)).all<{ day: string; n: number; sec: number }>(),
  ]);
  const genres = new Map<string, number>();
  let minutes = 0;
  const byFormat = new Map<string, number>(), byStatus: Partial<Record<Status, number>> = {};
  const scores = Array.from({ length: 10 }, () => 0);
  for (const r of rows.results) {
    const m = Math.max(0, r.episode || 0) * (r.duration_min || 24);
    minutes += m;
    if (STATUS_ORDER.includes(r.status)) byStatus[r.status as Status] = (byStatus[r.status as Status] ?? 0) + m;
    if (m) byFormat.set(formatLabel(r.kind), (byFormat.get(formatLabel(r.kind)) ?? 0) + m);
    if (r.score >= 1 && r.score <= 10) scores[r.score - 1]++;
    if (r.status !== 'completed') continue;
    try { for (const g of JSON.parse(r.genres || '[]')) if (typeof g === 'string' && !BANNED_GENRES.has(g)) genres.set(g, (genres.get(g) ?? 0) + 1); } catch { /* пропускаем */ }
  }
  // Любимые: досмотренные с самыми высокими личными оценками (саму оценку не отдаём)
  // Сначала явное «Избранное», затем досмотренные с высокими оценками
  const explicit = rows.results.filter((r) => r.favorite_at).sort((a, b) => b.favorite_at - a.favorite_at);
  const byScore = rows.results.filter((r) => !r.favorite_at && r.status === 'completed' && r.score >= 8).sort((a, b) => b.score - a.score);
  const favorites: ProfileListItem[] = withFavorites
    ? [...explicit, ...byScore].slice(0, 6).map((r) => ({ id: r.anime_id, url: r.url, title: r.title, poster: r.poster, episode: r.episode, total: r.episodes_total }))
    : [];
  const activity: Record<string, ActivityDay> = {};
  for (const r of days.results) {
    const min = Math.round(Math.max(r.m || 0, r.s || 0) / 60);
    if (!min && !r.n) continue;
    const day = (activity[dayOf(r.d * 86400 - TZ, TZ)] ??= { n: 0, min: 0, ...(withTitles ? { titles: [] } : {}) });
    day.n += r.n || 0;
    day.min += min;
    if (day.titles && r.title) day.titles.push({ title: r.title, n: r.n || 0, min });
  }
  // День, который есть и здесь, и в Yummy, — скорее всего, тот же просмотр: берём большее, не складываем
  for (const y of yummy.results) {
    const ymin = Math.round(y.sec / 60);
    if (!ymin && !y.n) continue;
    const day = (activity[y.day] ??= { n: 0, min: 0, ...(withTitles ? { titles: [] } : {}) });
    if (ymin > day.min || y.n > day.n) day.yummy = true;
    day.n = Math.max(day.n, y.n);
    day.min = Math.max(day.min, ymin);
  }
  for (const d of Object.values(activity)) d.titles?.sort((a, b) => b.min - a.min || b.n - a.n).splice(4);
  return {
    favorites,
    genres: [...genres].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, n]) => ({ name, n })),
    activity,
    hours: Math.round(minutes / 60),
    activeDays: total?.n ?? 0,
    timeByFormat: [...byFormat].sort((a, b) => b[1] - a[1]).map(([name, m]) => ({ name, hours: Math.round(m / 6) / 10 })),
    timeByStatus: Object.fromEntries(Object.entries(byStatus).map(([k, m]) => [k, Math.round((m ?? 0) / 6) / 10])),
    scoreDist: scores,
  };
}

/** Формат для статистики времени: ТВ-сериал, фильм, OVA, ONA, спешл, клип. */
export function formatLabel(kind: string | null): string {
  const k = (kind || '').toLowerCase();
  if (/п\/ф|фильм|movie/.test(k)) return 'Фильмы';
  if (k.includes('ova')) return 'OVA';
  if (k.includes('ona')) return 'ONA';
  if (k.includes('спешл') || k.includes('special')) return 'Спешлы';
  if (k.includes('клип') || k.includes('music')) return 'Клипы';
  if (k.includes('м.') || k.includes('коротк')) return 'Короткие сериалы';
  return 'ТВ-сериалы';
}

/** Ссылка подтверждена, если её ник совпадает с аккаунтом, привязанным к Nya. Показываем только то, что владелец сам открыл. */
export function verifiedLinks(links: Partial<Record<LinkService, string>>, tg: string | null, shiki: string | null): LinkService[] {
  const same = (a?: string, b?: string | null) => !!a && !!b && a.replace(/^@/, '').trim().toLowerCase() === b.replace(/^@/, '').trim().toLowerCase();
  const out: LinkService[] = [];
  if (same(links.telegram, tg)) out.push('telegram');
  if (same(links.shikimori, shiki)) out.push('shikimori');
  return out;
}
