// Расширенные данные публичного профиля: «о себе», аватар, подписчики, открытые списки, можно ли написать.
import type { Env } from '../env';
import type { DmPolicy, ProfileExtra, ProfileListItem, ProfileLists } from '../../shared/community';
import type { Status } from '../../shared/types';
import { STATUS_ORDER } from '../../shared/types';
import { pair, policyAllows } from './community';

const LIST_LIMIT = 30;

type P = { user_id: number; bio?: string | null; avatar?: string | null; show_lists?: number | null; dm_policy?: DmPolicy | null };

export async function profileExtra(env: Env, p: P, viewer: number | null, mayInteract: boolean): Promise<ProfileExtra> {
  const id = p.user_id;
  const [user, followers, following, comments] = await Promise.all([
    env.DB.prepare('SELECT created_at FROM users WHERE id = ?').bind(id).first<{ created_at: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM social_follows f JOIN social_profiles s ON s.user_id = f.follower_id WHERE f.target_id = ? AND s.enabled = 1 AND s.moderated = 0').bind(id).first<{ n: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM social_follows f JOIN social_profiles s ON s.user_id = f.target_id WHERE f.follower_id = ? AND s.enabled = 1 AND s.moderated = 0').bind(id).first<{ n: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE user_id = ? AND state = 'visible'").bind(id).first<{ n: number }>(),
  ]);
  let lists: ProfileLists | null = null;
  if (p.show_lists) {
    // Только статус, название и прогресс; оценки, причины и заметки остаются личными
    const rows = (await env.DB.prepare(`SELECT * FROM (SELECT anime_id, url, title, poster, status, episode, episodes_total, ROW_NUMBER() OVER (PARTITION BY status ORDER BY updated_at DESC) AS rn FROM entries WHERE user_id = ?) WHERE rn <= ${LIST_LIMIT}`).bind(id).all<any>()).results;
    const totals = (await env.DB.prepare('SELECT status, COUNT(*) AS n FROM entries WHERE user_id = ? GROUP BY status').bind(id).all<{ status: Status; n: number }>()).results;
    lists = { counts: {} };
    for (const t of totals) if (STATUS_ORDER.includes(t.status)) lists.counts[t.status] = t.n;
    for (const r of rows) {
      if (!STATUS_ORDER.includes(r.status)) continue;
      const item: ProfileListItem = { id: r.anime_id, url: r.url, title: r.title, poster: r.poster, episode: r.episode, total: r.episodes_total };
      (lists[r.status as Status] ??= []).push(item);
    }
  }
  let canMessage = false;
  if (viewer && viewer !== id && mayInteract) {
    const [lo, hi] = pair(viewer, id);
    const r = await env.DB.prepare(`SELECT
      EXISTS (SELECT 1 FROM social_follows WHERE follower_id = ?1 AND target_id = ?2) AND EXISTS (SELECT 1 FROM social_follows WHERE follower_id = ?2 AND target_id = ?1) AS mutual,
      EXISTS (SELECT 1 FROM dm_messages m JOIN dm_threads t ON t.id = m.thread_id WHERE t.user_lo = ?3 AND t.user_hi = ?4 AND m.sender_id = ?2) AS wrote`).bind(viewer, id, lo, hi).first<{ mutual: number; wrote: number }>();
    canMessage = policyAllows(p.dm_policy ?? 'mutual', !!r?.mutual, !!r?.wrote);
  }
  return {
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
