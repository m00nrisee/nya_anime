// Расширенные данные публичного профиля: «о себе», аватар, подписчики, открытые списки, можно ли написать.
import type { Env } from '../env';
import type { DmPolicy, ProfileExtra, ProfileListItem, ProfileLists, ProfileOverview } from '../../shared/community';
import { BANNED_GENRES } from './yani';
import { dayOf } from './history';
import { tzOffset } from '../../shared/timezone';
import type { Status } from '../../shared/types';
import { STATUS_ORDER } from '../../shared/types';
import { listsVisible, pair, policyAllows } from './community';
import { readListPrefs, type ListSort, type ListsAudience } from '../../shared/community';

const LIST_LIMIT = 30;

type P = { user_id: number; bio?: string | null; avatar?: string | null; show_lists?: number | null; show_stats?: number | null; dm_policy?: DmPolicy | null; lists_audience?: ListsAudience | null; list_prefs?: string | null };

const ORDER: Record<ListSort, string> = {
  updated: 'updated_at DESC',
  title: 'title COLLATE NOCASE ASC',
  progress: 'CAST(episode AS REAL) / NULLIF(episodes_total, 0) DESC, updated_at DESC',
  year: 'year DESC, updated_at DESC',
};

export async function profileExtra(env: Env, p: P, viewer: number | null, mayInteract: boolean): Promise<ProfileExtra> {
  const id = p.user_id;
  const [user, followers, following, comments] = await Promise.all([
    env.DB.prepare('SELECT created_at FROM users WHERE id = ?').bind(id).first<{ created_at: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM social_follows f JOIN social_profiles s ON s.user_id = f.follower_id WHERE f.target_id = ? AND s.enabled = 1 AND s.moderated = 0').bind(id).first<{ n: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM social_follows f JOIN social_profiles s ON s.user_id = f.target_id WHERE f.follower_id = ? AND s.enabled = 1 AND s.moderated = 0').bind(id).first<{ n: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE user_id = ? AND state = 'visible'").bind(id).first<{ n: number }>(),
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
    const rows = (await env.DB.prepare(`SELECT * FROM (SELECT anime_id, url, title, poster, status, episode, episodes_total, year, ROW_NUMBER() OVER (PARTITION BY status ORDER BY ${ORDER[prefs.sort]}) AS rn FROM entries WHERE user_id = ?) WHERE rn <= ${LIST_LIMIT} ORDER BY rn`).bind(id).all<any>()).results;
    const totals = (await env.DB.prepare('SELECT status, COUNT(*) AS n FROM entries WHERE user_id = ? GROUP BY status').bind(id).all<{ status: Status; n: number }>()).results;
    lists = { counts: {} };
    for (const t of totals) if (STATUS_ORDER.includes(t.status) && shown(t.status)) lists.counts[t.status] = t.n;
    for (const r of rows) {
      if (!STATUS_ORDER.includes(r.status) || !shown(r.status)) continue;
      const item: ProfileListItem = { id: r.anime_id, url: r.url, title: r.title, poster: r.poster, episode: r.episode, total: r.episodes_total, year: r.year ?? null };
      (lists[r.status as Status] ??= []).push(item);
    }
  }
  let canMessage = false;
  if (viewer && viewer !== id && mayInteract) {
    const [lo, hi] = pair(viewer, id);
    const r = await env.DB.prepare('SELECT EXISTS (SELECT 1 FROM dm_messages m JOIN dm_threads t ON t.id = m.thread_id WHERE t.user_lo = ?1 AND t.user_hi = ?2 AND m.sender_id = ?3) AS wrote').bind(lo, hi, id).first<{ wrote: number }>();
    canMessage = policyAllows(p.dm_policy ?? 'mutual', mutual, !!r?.wrote);
  }
  const overview = p.show_stats ? await profileOverview(env, id, canSee && prefs.favorites && shown('completed')) : null;
  return {
    listPrefs: prefs,
    listsHidden: !canSee,
    overview,
    bio: p.bio ?? '',
    avatar: p.avatar ?? null,
    joinedAt: user?.created_at ?? null,
    followers: followers?.n ?? 0,
    following: following?.n ?? 0,
    comments: comments?.n ?? 0,
    lists,
    canMessage,
  };
}

const WEEKS = 12;

async function profileOverview(env: Env, id: number, withFavorites: boolean): Promise<ProfileOverview> {
  const owner = await env.DB.prepare('SELECT tz FROM users WHERE id = ?').bind(id).first<{ tz: string | null }>();
  const TZ = tzOffset(owner?.tz ?? null);
  const since = Math.floor(Date.now() / 1000) - WEEKS * 7 * 86400 - 86400;
  const [rows, days, total] = await Promise.all([
    env.DB.prepare("SELECT anime_id, url, title, poster, status, episode, episodes_total, score, genres, duration_min FROM entries WHERE user_id = ? AND status IN ('completed', 'watching', 'paused')").bind(id).all<any>(),
    env.DB.prepare(`SELECT (at + ${TZ}) / 86400 AS d, COUNT(*) AS n FROM watch_log WHERE user_id = ? AND at >= ? AND filler_skipped = 0 GROUP BY d`).bind(id, since).all<{ d: number; n: number }>(),
    env.DB.prepare('SELECT COUNT(DISTINCT (at + ' + TZ + ') / 86400) AS n FROM watch_log WHERE user_id = ? AND filler_skipped = 0').bind(id).first<{ n: number }>(),
  ]);
  const genres = new Map<string, number>();
  let minutes = 0;
  for (const r of rows.results) {
    minutes += Math.max(0, r.episode || 0) * (r.duration_min || 24);
    if (r.status !== 'completed') continue;
    try { for (const g of JSON.parse(r.genres || '[]')) if (typeof g === 'string' && !BANNED_GENRES.has(g)) genres.set(g, (genres.get(g) ?? 0) + 1); } catch { /* пропускаем */ }
  }
  // Любимые: досмотренные с самыми высокими личными оценками (саму оценку не отдаём)
  const favorites: ProfileListItem[] = withFavorites
    ? rows.results.filter((r) => r.status === 'completed' && r.score >= 8).sort((a, b) => b.score - a.score).slice(0, 6)
      .map((r) => ({ id: r.anime_id, url: r.url, title: r.title, poster: r.poster, episode: r.episode, total: r.episodes_total }))
    : [];
  const activity: Record<string, number> = {};
  for (const d of days.results) activity[dayOf(d.d * 86400 - TZ, TZ)] = d.n;
  return {
    favorites,
    genres: [...genres].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, n]) => ({ name, n })),
    activity,
    hours: Math.round(minutes / 60),
    activeDays: total?.n ?? 0,
  };
}
