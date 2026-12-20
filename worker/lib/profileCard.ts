// Мини-профиль: лёгкая карточка для наведения и её настройки.
import type { Ctx } from '../routes';
import { CARD_STATS, readCard, type CardStat, type ProfileCard } from '../../shared/profileCard';
import { readListPrefs, type ListsAudience } from '../../shared/community';
import { currentUser, requireUser } from './auth';
import { limitAction } from './auth-limit';
import { achievementsFor } from './achievements';
import { listsVisible } from './community';
import { body, HttpError, json, notFound, type Router } from './http';
import { ONLINE_WINDOW } from './presence';
import { publicHandle } from './social';

interface Row { user_id: number; handle: string; display_name: string; avatar: string | null; banner: string | null; badge: string | null; bio: string; show_stats: number; show_online: number; lists_audience: ListsAudience | null; show_lists: number; list_prefs: string; card: string | null }

export function registerProfileCard(router: Router<Ctx>) {
  router.get('/api/social/card/:handle', async (req, { env }, { handle }) => {
    const h = publicHandle(handle);
    if (!h) throw notFound('Профиль не найден');
    const p = await env.DB.prepare('SELECT user_id, handle, display_name, avatar, banner, badge, bio, show_stats, show_online, lists_audience, show_lists, list_prefs, card FROM social_profiles WHERE handle = ? AND enabled = 1 AND moderated = 0').bind(h).first<Row>();
    if (!p) throw notFound('Профиль не найден');
    const u = await currentUser(req, env);
    const own = u?.id === p.user_id;
    const rel = u && !own ? await env.DB.prepare(`SELECT EXISTS(SELECT 1 FROM social_follows WHERE follower_id = ?1 AND target_id = ?2) AS f, EXISTS(SELECT 1 FROM social_follows WHERE follower_id = ?2 AND target_id = ?1) AS i,
      EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?2) OR (blocker_id = ?2 AND target_id = ?1)) AS b`).bind(u.id, p.user_id).first<{ f: number; i: number; b: number }>() : null;
    if (rel?.b) throw notFound('Профиль не найден');
    const mutual = !!rel?.f && !!rel?.i;
    const prefs = readCard(p.card);
    const want = new Set<CardStat>(p.show_stats ? prefs.stats : []);
    const needAch = !!p.show_stats || own;
    const [user, base, ach, extra] = await Promise.all([
      env.DB.prepare('SELECT last_seen_at, seen_streak FROM users WHERE id = ?').bind(p.user_id).first<{ last_seen_at: number | null; seen_streak: number | null }>(),
      p.show_stats || own ? env.DB.prepare("SELECT SUM(status = 'completed') AS completed, SUM(MAX(episode, 0)) AS episodes, SUM(score BETWEEN 1 AND 10) AS rated FROM entries WHERE user_id = ?").bind(p.user_id).first<{ completed: number | null; episodes: number | null; rated: number | null }>() : null,
      needAch ? achievementsFor(env, p.user_id) : null,
      own || want.has('friends') || want.has('comments') ? env.DB.prepare(`SELECT (SELECT COUNT(*) FROM social_follows f JOIN social_follows b ON b.follower_id = f.target_id AND b.target_id = f.follower_id JOIN social_profiles s ON s.user_id = f.target_id WHERE f.follower_id = ?1 AND s.enabled = 1 AND s.moderated = 0) AS friends,
        (SELECT COUNT(*) FROM comments WHERE user_id = ?1 AND state = 'visible') AS comments`).bind(p.user_id).first<{ friends: number; comments: number }>() : null,
    ]);
    const showOnline = own || p.show_online !== 0;
    const t = Math.floor(Date.now() / 1000);
    const value: Record<CardStat, number> = {
      completed: base?.completed ?? 0,
      episodes: base?.episodes ?? 0,
      rated: base?.rated ?? 0,
      hours: ach?.items.find((i) => i.id === 'hours')?.value ?? 0,
      level: ach?.level.level ?? 0,
      friends: extra?.friends ?? 0,
      comments: extra?.comments ?? 0,
      streak: showOnline ? user?.seen_streak ?? 0 : 0,
    };
    const stats = [...want].filter((id) => id !== 'streak' || showOnline).map((id) => ({ id, label: CARD_STATS.find((s) => s.id === id)!.label, value: value[id] }));
    // Значки: выбранные владельцем (если открыты), иначе лучшие по ступени
    let badges: ProfileCard['badges'] = [];
    if (ach && p.show_stats) {
      const open = ach.items.filter((i) => i.tier > 0);
      const chosen = prefs.badges.map((id) => open.find((i) => i.id === id)).filter((x): x is NonNullable<typeof x> => !!x);
      const pick = chosen.length ? chosen : [...open].sort((a, b) => b.tier - a.tier || b.value - a.value).slice(0, 3);
      badges = pick.map((i) => ({ id: i.id, title: i.title, tier: i.tier }));
    }
    let watching: ProfileCard['watching'] = null;
    const audience: ListsAudience = p.lists_audience ?? (p.show_lists ? 'all' : 'none');
    if ((prefs.watching || own) && listsVisible(audience, { own, authed: !!u, mutual }) && (own || !readListPrefs(p.list_prefs).hidden.includes('watching'))) {
      const w = await env.DB.prepare("SELECT title, url, poster, episode, episodes_total FROM entries WHERE user_id = ? AND status = 'watching' ORDER BY updated_at DESC LIMIT 1").bind(p.user_id).first<{ title: string; url: string; poster: string | null; episode: number; episodes_total: number | null }>();
      if (w) watching = { title: w.title, url: w.url, poster: w.poster, episode: w.episode, total: w.episodes_total };
    }
    const card: ProfileCard = {
      handle: p.handle,
      displayName: p.display_name,
      avatar: p.avatar ?? null,
      banner: p.banner ?? null,
      badge: p.badge === 'owner' ? 'owner' : null,
      bio: prefs.bio && p.bio ? p.bio.slice(0, 140) : null,
      accent: prefs.accent,
      online: showOnline && user ? { online: !!user.last_seen_at && t - user.last_seen_at < ONLINE_WINDOW, lastSeen: user.last_seen_at } : null,
      level: ach && p.show_stats ? { level: ach.level.level, title: ach.level.title } : null,
      stats,
      badges,
      watching,
      viewer: { own, mutual, following: !!rel?.f, incoming: !!rel?.i },
    };
    if (own) {
      // Владельцу — всё, из чего можно выбрать: предпросмотр в настройках меняется без запросов
      card.options = { values: value, badges: (ach?.items ?? []).filter((i) => i.tier > 0).sort((a, b) => b.tier - a.tier).map((i) => ({ id: i.id, title: i.title, tier: i.tier })), bio: p.bio ? p.bio.slice(0, 140) : null, showStats: !!p.show_stats, watching };
      if (!prefs.watching) card.watching = null;
    }
    return json(card, { headers: { 'cache-control': 'private, max-age=60' } });
  });

  router.put('/api/social/me/card', async (req, { env }) => {
    const u = await requireUser(req, env);
    const prefs = readCard(await body<unknown>(req));
    await limitAction(env, 'profile:card:' + u.id, 60, 3600, 'Слишком много изменений: попробуй позже');
    const r = await env.DB.prepare('UPDATE social_profiles SET card = ? WHERE user_id = ? AND moderated = 0').bind(JSON.stringify(prefs), u.id).run();
    if (!r.meta.changes) throw new HttpError(409, 'Сначала открой профиль');
    return json({ card: prefs });
  });

  router.get('/api/social/me/card', async (req, { env }) => {
    const u = await requireUser(req, env);
    const r = await env.DB.prepare('SELECT card FROM social_profiles WHERE user_id = ?').bind(u.id).first<{ card: string | null }>();
    return json({ card: readCard(r?.card ?? null) });
  });
}
