// Сообщество: комментарии к тайтлам, личные сообщения, уведомления, модерация.
// Писать может только аккаунт с открытым профилем (псевдоним), не скрытым модератором.
import type { Env } from '../env';
import type { Ctx } from '../routes';
import type { AnimeDiscussion, Author, ChatMessage, Comment, CommentPage, CommentThread, CommenterState, CommunityReport, Counts, DmConversation, DmMessage, DmPolicy, DmThread } from '../../shared/community';
import type { Notice } from '../../shared/notices';
import { readNotifyPrefs, validNotifyPrefs } from '../../shared/notices';
import { pushNotice } from './notices';
import { touchOnline } from './presence';
import { checkAchievements } from './achievements';
import { touchSession } from './securityRoutes';
import { CHAT_MAX, COMMENT_MAX, MESSAGE_MAX } from '../../shared/community';
import { assertCanWrite, logMod, newbieLimit } from './moderation';
import { gifLabel } from '../../shared/gif';
import { currentUser, requireUser, type UserRow } from './auth';
import { limitAction } from './auth-limit';
import { bad, body, HttpError, intParam, json, notFound, now, type Router } from './http';
import { publicHandle } from './social';
import { getAnime } from './yani';
import { cleanBody, excerpt, hasLink, LINK_AGE, pair, policyAllows, toAuthor } from './community';

const PAGE = 20;
const LATEST = 3;
const AUTO_HIDE = 3; // столько разных жалоб скрывают комментарий до решения модератора
const validId = (v: string) => (/^\d{1,12}$/.test(v) && Number(v) > 0 ? Number(v) : null);
const isAdmin = (u: UserRow | null) => u?.role === 'admin';

type ProfileRow = { user_id: number; handle: string; display_name: string; avatar: string | null; enabled: number; moderated: number; dm_policy: DmPolicy };
const PROFILE = 'user_id, handle, display_name, avatar, enabled, moderated, dm_policy';
const ownProfile = (env: Env, id: number) => env.DB.prepare(`SELECT ${PROFILE} FROM social_profiles WHERE user_id = ?`).bind(id).first<ProfileRow>();
async function visibleProfile(env: Env, handle: string) {
  const h = publicHandle(handle);
  if (!h) throw notFound('Профиль не найден');
  const p = await env.DB.prepare(`SELECT ${PROFILE} FROM social_profiles WHERE handle = ? AND enabled = 1 AND moderated = 0`).bind(h).first<ProfileRow>();
  if (!p) throw notFound('Профиль не найден');
  return p;
}
function commenterState(u: UserRow | null, p: ProfileRow | null): CommenterState {
  if (!u) return { state: 'guest', author: null, admin: false };
  const admin = isAdmin(u);
  if (!p) return { state: 'no_profile', author: null, admin };
  if (p.moderated) return { state: 'moderated', author: null, admin };
  if (!p.enabled) return { state: 'disabled', author: null, admin };
  return { state: 'ok', author: toAuthor(p), admin };
}
/** Писать комментарии и сообщения — только с открытым профилем. */
async function requireAuthor(req: Request, env: Env) {
  const u = await requireUser(req, env);
  const p = await ownProfile(env, u.id);
  const s = commenterState(u, p);
  if (s.state === 'moderated') throw new HttpError(403, 'Профиль скрыт модератором');
  if (s.state !== 'ok') throw new HttpError(403, 'Сначала создай открытый профиль с псевдонимом');
  await assertCanWrite(env, u.id);
  if (!isAdmin(u)) await newbieLimit(env, u.id, await accountAge(env, u.id));
  return { u, p: p! };
}
async function blockedEither(env: Env, a: number, b: number) {
  return !!(await env.DB.prepare('SELECT 1 FROM social_blocks WHERE (blocker_id = ?1 AND target_id = ?2) OR (blocker_id = ?2 AND target_id = ?1)').bind(a, b).first());
}
async function accountAge(env: Env, id: number) {
  const r = await env.DB.prepare('SELECT created_at FROM users WHERE id = ?').bind(id).first<{ created_at: number }>();
  return now() - (r?.created_at ?? now());
}
async function notify(env: Env, userId: number, kind: 'reply' | 'like' | 'follow' | 'friend', actorId: number, commentId: number | null) {
  await pushNotice(env, { userId, kind, actorId, commentId });
}

// ---------- Комментарии ----------

/**
 * Обсуждение публикации живёт в той же таблице comments: anime_id = −id публикации
 * (id тайтлов всегда положительные, поэтому выборки по тайтлу их не задевают).
 */
export const postThread = (postId: number) => -postId;
/** Комментарий показывается в общих лентах, только пока жива его публикация. */
const LIVE_THREAD = `(c.anime_id > 0 OR EXISTS (SELECT 1 FROM posts lp WHERE lp.id = -c.anime_id AND lp.state = 'visible'))`;

/** Общая выборка: комментарий, автор, адресат ответа и отметка «нравится». ?1 — id зрителя (0 для гостя). */
const COMMENT_SELECT = `SELECT c.id, c.parent_id, c.user_id, c.body, c.spoiler, c.state, c.likes, c.dislikes, c.replies, c.created_at, c.edited_at, c.episode, c.timecode, c.anime_id, c.anime_url, c.anime_title,
  p.handle, p.display_name, p.avatar, p.enabled, p.moderated, p.badge,
  rp.handle AS r_handle, rp.display_name AS r_name, rp.avatar AS r_avatar, rp.enabled AS r_enabled, rp.moderated AS r_moderated,
  c.reply_cid AS q_id, qc.body AS q_body, qc.spoiler AS q_spoiler, qc.state AS q_state,
  EXISTS (SELECT 1 FROM comment_likes l WHERE l.comment_id = c.id AND l.user_id = ?1) AS liked,
  EXISTS (SELECT 1 FROM comment_dislikes d WHERE d.comment_id = c.id AND d.user_id = ?1) AS disliked
  FROM comments c LEFT JOIN social_profiles p ON p.user_id = c.user_id LEFT JOIN social_profiles rp ON rp.user_id = c.reply_to
  LEFT JOIN comments qc ON qc.id = c.reply_cid`;
/** Видимость: не от скрытых модератором и не от заблокированных зрителем; скрытые — только автору и админу. ?1 — зритель, ?2 — админ. */
const COMMENT_VISIBLE = `COALESCE(p.moderated, 0) = 0 AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE b.blocker_id = ?1 AND b.target_id = c.user_id)
  AND (c.state = 'visible' OR c.replies > 0 OR (c.state = 'hidden' AND (c.user_id = ?1 OR ?2 = 1)))`;
type CommentRow = {
  id: number; parent_id: number | null; user_id: number; body: string; spoiler: number; state: Comment['state']; likes: number; dislikes?: number; replies: number; created_at: number; edited_at: number | null; episode: number | null; timecode?: number | null;
  anime_id: number; anime_url: string; anime_title: string; handle: string | null; display_name: string | null; avatar: string | null; enabled: number | null; moderated: number | null; badge?: string | null;
  r_handle: string | null; r_name: string | null; r_avatar: string | null; r_enabled: number | null; r_moderated: number | null; liked: number; disliked?: number;
  q_id: number | null; q_body: string | null; q_spoiler: number | null; q_state: string | null;
};
/** Короткая цитата комментария, на который ответили: без спойлеров и удалённого текста. */
function toQuote(r: CommentRow): Comment['quote'] {
  if (!r.q_id) return null;
  if (r.q_state !== 'visible' || r.q_body == null) return { id: r.q_id, text: null, spoiler: false };
  if (r.q_spoiler) return { id: r.q_id, text: null, spoiler: true };
  const t = gifLabel(r.q_body).replace(/\s+/g, ' ').trim();
  return { id: r.q_id, text: t.length > 120 ? t.slice(0, 117).trimEnd() + '…' : t, spoiler: false };
}
function toComment(r: CommentRow, viewer: number, admin: boolean, withAnime = false): Comment {
  const showBody = r.state === 'visible' || (r.state === 'hidden' && (r.user_id === viewer || admin));
  return {
    id: r.id,
    parentId: r.parent_id,
    author: toAuthor(r),
    replyTo: toAuthor({ handle: r.r_handle, display_name: r.r_name, avatar: r.r_avatar, enabled: r.r_enabled, moderated: r.r_moderated }),
    quote: toQuote(r),
    body: showBody ? r.body : '',
    spoiler: !!r.spoiler,
    state: r.state,
    likes: r.likes,
    liked: !!r.liked,
    dislikes: r.dislikes ?? 0,
    disliked: !!r.disliked,
    replies: r.replies,
    createdAt: r.created_at,
    editedAt: r.edited_at,
    episode: r.episode ?? null,
    timecode: r.timecode ?? null,
    mine: r.user_id === viewer,
    ...(withAnime ? { anime: { id: r.anime_id, url: r.anime_url, title: r.anime_title } } : {}),
  };
}
async function loadComment(env: Env, id: number, viewer = 0) {
  return env.DB.prepare(`${COMMENT_SELECT} WHERE c.id = ?2`).bind(viewer, id).first<CommentRow>();
}

/** Таймкод серии в секундах: 0…6 часов. null — нет; undefined — некорректный. */
export const timecodeParam = (v: unknown): number | null | undefined => {
  if (v === undefined || v === null || v === '') return null;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 6 * 3600 ? v : undefined;
};

/** Номер серии из запроса/тела: 1…5000, иначе null. */
export const episodeParam = (v: unknown): number | null => {
  const n = typeof v === 'string' && /^\d{1,4}$/.test(v) ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isSafeInteger(n) && n >= 1 && n <= 5000 ? n : null;
};

async function listComments(env: Env, animeId: number, viewer: UserRow | null, sort: 'new' | 'top', offset: number, episode: number | null = null): Promise<CommentPage> {
  const v = viewer?.id ?? 0, admin = isAdmin(viewer) ? 1 : 0;
  const order = sort === 'top' ? 'c.likes DESC, c.id DESC' : 'c.id DESC';
  const epRoot = episode ? ' AND c.episode = ?6' : '';
  const epAll = episode ? ' AND COALESCE(c.episode, (SELECT r.episode FROM comments r WHERE r.id = c.parent_id)) = ?2' : '';
  const [roots, total, eps, me] = await Promise.all([
    env.DB.prepare(`${COMMENT_SELECT} WHERE c.anime_id = ?3 AND c.parent_id IS NULL${epRoot} AND ${COMMENT_VISIBLE} ORDER BY ${order} LIMIT ?4 OFFSET ?5`).bind(v, admin, animeId, PAGE + 1, offset, ...(episode ? [episode] : [])).all<CommentRow>(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM comments c LEFT JOIN social_profiles p ON p.user_id = c.user_id WHERE c.anime_id = ?1${epAll} AND c.state = 'visible' AND COALESCE(p.moderated, 0) = 0`).bind(animeId, ...(episode ? [episode] : [])).first<{ n: number }>(),
    env.DB.prepare("SELECT c.episode AS e, COUNT(*) AS n FROM comments c LEFT JOIN social_profiles p ON p.user_id = c.user_id WHERE c.anime_id = ? AND c.parent_id IS NULL AND c.episode IS NOT NULL AND c.state = 'visible' AND COALESCE(p.moderated, 0) = 0 GROUP BY c.episode ORDER BY c.episode LIMIT 500").bind(animeId).all<{ e: number; n: number }>(),
    viewer ? ownProfile(env, viewer.id) : Promise.resolve(null),
  ]);
  const page = roots.results.slice(0, PAGE);
  const latest = new Map<number, Comment[]>();
  if (page.length) {
    const ids = page.map((r) => r.id);
    const rows = await env.DB.prepare(`SELECT * FROM (SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x.parent_id ORDER BY x.id DESC) AS rn FROM (${COMMENT_SELECT} WHERE c.parent_id IN (${ids.map((_, i) => '?' + (i + 3)).join(',')}) AND ${COMMENT_VISIBLE}) x) WHERE rn <= ${LATEST} ORDER BY id`)
      .bind(v, admin, ...ids).all<CommentRow>();
    for (const r of rows.results) {
      const list = latest.get(r.parent_id!) ?? [];
      list.push(toComment(r, v, !!admin));
      latest.set(r.parent_id!, list);
    }
  }
  return {
    total: total?.n ?? 0,
    items: page.map((r): CommentThread => ({ ...toComment(r, v, !!admin), latest: latest.get(r.id) ?? [] })),
    nextCursor: roots.results.length > PAGE ? offset + PAGE : null,
    episodes: eps.results.map((r) => ({ episode: r.e, count: r.n })),
    me: commenterState(viewer, me),
  };
}

// ---------- Личные сообщения ----------

type ThreadRow = { id: number; user_lo: number; user_hi: number; last_id: number; last_at: number; lo_read: number; hi_read: number; lo_cleared: number; hi_cleared: number };
const side = (t: ThreadRow, me: number) => (t.user_lo === me ? { read: t.lo_read, cleared: t.lo_cleared, readCol: 'lo_read', clearCol: 'lo_cleared' } : { read: t.hi_read, cleared: t.hi_cleared, readCol: 'hi_read', clearCol: 'hi_cleared' });
async function threadOf(env: Env, a: number, b: number) {
  const [lo, hi] = pair(a, b);
  return env.DB.prepare('SELECT * FROM dm_threads WHERE user_lo = ? AND user_hi = ?').bind(lo, hi).first<ThreadRow>();
}
/** Можно ли писать собеседнику и почему нет. */
async function sendCheck(env: Env, me: UserRow, myProfile: ProfileRow | null, peer: ProfileRow, thread: ThreadRow | null): Promise<string | null> {
  if (peer.user_id === me.id) return 'Это твой профиль';
  const s = commenterState(me, myProfile).state;
  if (s === 'moderated') return 'Профиль скрыт модератором';
  if (s !== 'ok') return 'Чтобы писать, открой свой профиль';
  if (await blockedEither(env, me.id, peer.user_id)) return 'Переписка недоступна';
  const rel = await env.DB.prepare('SELECT EXISTS (SELECT 1 FROM social_follows WHERE follower_id = ?1 AND target_id = ?2) AND EXISTS (SELECT 1 FROM social_follows WHERE follower_id = ?2 AND target_id = ?1) AS mutual').bind(me.id, peer.user_id).first<{ mutual: number }>();
  const theyWrote = thread ? !!(await env.DB.prepare('SELECT 1 FROM dm_messages WHERE thread_id = ? AND sender_id = ? LIMIT 1').bind(thread.id, peer.user_id).first()) : false;
  if (!policyAllows(peer.dm_policy, !!rel?.mutual, theyWrote)) return peer.dm_policy === 'none' ? 'Пользователь не принимает сообщения' : 'Пользователь принимает сообщения только от взаимных подписок';
  return null;
}

async function counts(env: Env, u: UserRow): Promise<Counts> {
  await touchOnline(env, u.id);
  await checkAchievements(env, u.id).catch(() => {});
  const [m, n, p] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM dm_messages m JOIN dm_threads t ON t.id = m.thread_id
      WHERE (t.user_lo = ?1 OR t.user_hi = ?1) AND m.sender_id <> ?1 AND m.deleted = 0
      AND m.id > CASE WHEN t.user_lo = ?1 THEN MAX(t.lo_read, t.lo_cleared) ELSE MAX(t.hi_read, t.hi_cleared) END
      AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE b.blocker_id = ?1 AND b.target_id = m.sender_id)`).bind(u.id).first<{ n: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM notices WHERE user_id = ? AND seen = 0').bind(u.id).first<{ n: number }>(),
    ownProfile(env, u.id),
  ]);
  const [a, req] = await Promise.all([
    env.DB.prepare('SELECT key FROM avatars WHERE user_id = ?').bind(u.id).first<{ key: string }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM social_follows f WHERE f.target_id = ?1 AND NOT EXISTS (SELECT 1 FROM social_follows b WHERE b.follower_id = ?1 AND b.target_id = f.follower_id) AND NOT EXISTS (SELECT 1 FROM social_blocks k WHERE k.blocker_id = ?1 AND k.target_id = f.follower_id)').bind(u.id).first<{ n: number }>(),
  ]);
  const last = await env.DB.prepare('SELECT MAX(id) AS id FROM notices WHERE user_id = ? AND seen = 0').bind(u.id).first<{ id: number | null }>();
  return { messages: m?.n ?? 0, notifications: n?.n ?? 0, requests: req?.n ?? 0, lastNotice: last?.id ?? 0, handle: p?.enabled && !p.moderated ? p.handle : null, avatar: a ? '/api/avatars/' + a.key : null };
}

type CommentTarget = { thread: number; url: string; title: string; owner: { userId: number; postId: number } | null };
async function livePost(env: Env, id: number) {
  return env.DB.prepare("SELECT id, user_id, title, kind FROM posts WHERE id = ? AND state = 'visible'").bind(id).first<{ id: number; user_id: number; title: string; kind: string }>();
}
/** Новый комментарий к тайтлу или публикации; resolve проверяет, что обсуждение существует. */
async function addComment(req: Request, env: Env, resolve: () => Promise<CommentTarget>) {
  const { u } = await requireAuthor(req, env);
  const target = await resolve();
  const animeId = target.thread;
  const b = await body<{ body?: unknown; spoiler?: unknown; parentId?: unknown; episode?: unknown; timecode?: unknown }>(req);
  if (b.episode !== undefined && b.episode !== null && episodeParam(b.episode) === null) throw bad('Некорректный номер серии');
  if (animeId < 0 && (b.episode != null || b.timecode != null)) throw bad('У публикаций нет серий');
  const tc = timecodeParam(b.timecode);
  if (tc === undefined) throw bad('Некорректный таймкод');
  const text = cleanBody(b.body, COMMENT_MAX);
  if (!text) throw bad(`Комментарий: от 1 до ${COMMENT_MAX} символов`);
  if (hasLink(text) && (await accountAge(env, u.id)) < LINK_AGE) throw bad('Ссылки можно оставлять через три дня после регистрации');
  let parent: { id: number; parent_id: number | null; user_id: number; episode: number | null } | null = null;
  if (b.parentId !== undefined && b.parentId !== null) {
    const pid = typeof b.parentId === 'number' && Number.isSafeInteger(b.parentId) && b.parentId > 0 ? b.parentId : null;
    if (!pid) throw bad('Некорректный ответ');
    parent = await env.DB.prepare("SELECT id, parent_id, user_id, episode FROM comments WHERE id = ? AND anime_id = ? AND state = 'visible'").bind(pid, animeId).first();
    if (!parent) throw notFound('Комментарий, на который ты отвечаешь, удалён');
    if (await blockedEither(env, u.id, parent.user_id)) throw new HttpError(403, 'Ответить этому пользователю нельзя');
  }
  await limitAction(env, 'comment:min:' + u.id, 4, 60, 'Не так быстро: подожди минуту');
  await limitAction(env, 'comment:day:' + u.id, 150, 86400, 'Дневной лимит комментариев исчерпан');
  const dup = await env.DB.prepare('SELECT 1 FROM comments WHERE user_id = ? AND anime_id = ? AND body = ? AND created_at > ?').bind(u.id, animeId, text, now() - 600).first();
  if (dup) throw new HttpError(409, 'Такой комментарий уже отправлен');
  const root = parent ? parent.parent_id ?? parent.id : null;
  const replyTo = parent && parent.parent_id ? parent.user_id : null;
  const replyCid = parent && parent.parent_id ? parent.id : null;
  // Ответ живёт в серии корня; у корня — серия из запроса (или общее обсуждение).
  const episode = parent ? (parent.parent_id ? (await env.DB.prepare('SELECT episode FROM comments WHERE id = ?').bind(root).first<{ episode: number | null }>())?.episode ?? null : parent.episode) : episodeParam(b.episode);
  // Таймкод — только у корня ветки с серией: «на 12:34 вот это…»
  const timecode = !root && episode && tc !== null ? tc : null;
  const r = await env.DB.prepare('INSERT INTO comments (anime_id, anime_url, anime_title, user_id, parent_id, reply_to, reply_cid, body, spoiler, episode, timecode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(animeId, target.url, target.title.slice(0, 200), u.id, root, replyTo, replyCid, text, b.spoiler === true ? 1 : 0, episode, timecode, now()).run();
  const newId = Number(r.meta.last_row_id);
  if (root) {
    await env.DB.prepare('UPDATE comments SET replies = replies + 1 WHERE id = ?').bind(root).run();
    await notify(env, parent!.user_id, 'reply', u.id, newId);
  }
if (!root && target.owner && target.owner.userId !== u.id && !(await blockedEither(env, u.id, target.owner.userId)))
  await pushNotice(env, { userId: target.owner.userId, kind: 'post_comment', actorId: u.id, commentId: newId, postId: target.owner.postId });
return { comment: toComment((await loadComment(env, newId, u.id))!, u.id, isAdmin(u)) };
}

export function registerCommunityRoutes(router: Router<Ctx>) {
  router.get('/api/anime/:id/comments', async (req, { env, url }, { id }) => {
    const animeId = validId(id);
    if (!animeId) throw bad('Некорректный тайтл');
    const sort = url.searchParams.get('sort') === 'top' ? 'top' : 'new';
    return json(await listComments(env, animeId, await currentUser(req, env), sort, intParam(url.searchParams.get('cursor'), 0, 0, 100000), episodeParam(url.searchParams.get('episode'))));
  });

  router.get('/api/comments/:id/replies', async (req, { env }, { id }) => {
    const cid = validId(id);
    if (!cid) throw bad('Некорректный комментарий');
    const u = await currentUser(req, env), v = u?.id ?? 0, admin = isAdmin(u) ? 1 : 0;
    const rows = await env.DB.prepare(`${COMMENT_SELECT} WHERE c.parent_id = ?3 AND ${COMMENT_VISIBLE} ORDER BY c.id LIMIT 300`).bind(v, admin, cid).all<CommentRow>();
    return json({ items: rows.results.map((r) => toComment(r, v, !!admin)) });
  });

  router.post('/api/anime/:id/comments', async (req, { env }, { id }) => {
    const animeId = validId(id);
    if (!animeId) throw bad('Некорректный тайтл');
    return json(await addComment(req, env, async () => {
      const a = await getAnime(animeId).catch(() => null);
      if (!a) throw notFound('Тайтл не найден');
      return { thread: animeId, url: a.url, title: a.title, owner: null };
    }));
  });

  /** Обсуждение публикации: те же комментарии, но без серий и таймкодов. */
  router.get('/api/news/:id/comments', async (req, { env, url }, { id }) => {
    const pid = validId(id);
    if (!pid) throw bad('Некорректная публикация');
    if (!(await livePost(env, pid))) throw notFound('Публикация не найдена');
    const sort = url.searchParams.get('sort') === 'top' ? 'top' : 'new';
    return json(await listComments(env, postThread(pid), await currentUser(req, env), sort, intParam(url.searchParams.get('cursor'), 0, 0, 100000)));
  });
  router.post('/api/news/:id/comments', async (req, { env }, { id }) => {
    const pid = validId(id);
    if (!pid) throw bad('Некорректная публикация');
    return json(await addComment(req, env, async () => {
      const p = await livePost(env, pid);
      if (!p) throw notFound('Публикация не найдена');
      // Официальные новости пишет команда сайта — уведомлять о каждом отзыве некого.
      return { thread: postThread(pid), url: String(pid), title: p.title, owner: p.kind === 'official' ? null : { userId: p.user_id, postId: pid } };
    }));
  });

  router.put('/api/comments/:id', async (req, { env }, { id }) => {
    const cid = validId(id);
    if (!cid) throw bad('Некорректный комментарий');
    const { u } = await requireAuthor(req, env);
    const b = await body<{ body?: unknown; spoiler?: unknown }>(req);
    const text = cleanBody(b.body, COMMENT_MAX);
    if (!text) throw bad(`Комментарий: от 1 до ${COMMENT_MAX} символов`);
    if (hasLink(text) && (await accountAge(env, u.id)) < LINK_AGE) throw bad('Ссылки можно оставлять через три дня после регистрации');
    await limitAction(env, 'comment:edit:' + u.id, 20, 3600, 'Слишком много правок: попробуй позже');
    const r = await env.DB.prepare("UPDATE comments SET body = ?, spoiler = ?, edited_at = ? WHERE id = ? AND user_id = ? AND state = 'visible'").bind(text, b.spoiler === true ? 1 : 0, now(), cid, u.id).run();
    if (!r.meta.changes) throw notFound('Комментарий не найден');
    return json({ comment: toComment((await loadComment(env, cid, u.id))!, u.id, isAdmin(u)) });
  });

  /** Удаление: автор — «удалён», админ — «скрыт модератором». Ответы остаются. */
  router.del('/api/comments/:id', async (req, { env }, { id }) => {
    const cid = validId(id);
    if (!cid) throw bad('Некорректный комментарий');
    const u = await requireUser(req, env);
    const c = await env.DB.prepare('SELECT id, parent_id, user_id, state FROM comments WHERE id = ?').bind(cid).first<{ id: number; parent_id: number | null; user_id: number; state: string }>();
    if (!c || (c.user_id !== u.id && !isAdmin(u))) throw notFound('Комментарий не найден');
    if (c.state !== 'visible') return json({ ok: true });
    const own = c.user_id === u.id;
    const stmts = [env.DB.prepare(own ? "UPDATE comments SET state = 'deleted', body = '' WHERE id = ? AND state = 'visible'" : "UPDATE comments SET state = 'hidden' WHERE id = ? AND state = 'visible'").bind(cid)];
    if (c.parent_id) stmts.push(env.DB.prepare('UPDATE comments SET replies = MAX(replies - 1, 0) WHERE id = ?').bind(c.parent_id));
    if (!own) stmts.push(env.DB.prepare("UPDATE comment_reports SET state = 'hidden' WHERE comment_id = ? AND state = 'open'").bind(cid));
    await env.DB.batch(stmts);
    return json({ ok: true });
  });

  /** Лайк и дизлайк взаимоисключающие: повторное нажатие снимает отметку, другая кнопка — переставляет. */
  const vote = (mark: 'like' | 'dislike') => async (req: Request, { env }: Ctx, { id }: Record<string, string>) => {
    const cid = validId(id);
    if (!cid) throw bad('Некорректный комментарий');
    const u = await requireUser(req, env);
    await limitAction(env, 'comment:like:' + u.id, 60, 60, 'Слишком часто');
    const c = await env.DB.prepare("SELECT user_id FROM comments WHERE id = ? AND state = 'visible'").bind(cid).first<{ user_id: number }>();
    if (!c) throw notFound('Комментарий не найден');
    if (c.user_id === u.id) throw bad('Свой комментарий оценить нельзя');
    const [mine, other] = mark === 'like' ? ['comment_likes', 'comment_dislikes'] : ['comment_dislikes', 'comment_likes'];
    const del = await env.DB.prepare(`DELETE FROM ${mine} WHERE comment_id = ? AND user_id = ?`).bind(cid, u.id).run();
    const on = !del.meta.changes;
    if (on) await env.DB.batch([
      env.DB.prepare(`DELETE FROM ${other} WHERE comment_id = ? AND user_id = ?`).bind(cid, u.id),
      env.DB.prepare(`INSERT OR IGNORE INTO ${mine} (comment_id, user_id, created_at) VALUES (?, ?, ?)`).bind(cid, u.id, now()),
    ]);
    await env.DB.prepare('UPDATE comments SET likes = (SELECT COUNT(*) FROM comment_likes WHERE comment_id = ?1), dislikes = (SELECT COUNT(*) FROM comment_dislikes WHERE comment_id = ?1) WHERE id = ?1').bind(cid).run();
    if (on && mark === 'like') {
      const me = await ownProfile(env, u.id);
      if (me?.enabled && !me.moderated) await notify(env, c.user_id, 'like', u.id, cid);
    }
    const n = await env.DB.prepare('SELECT likes, dislikes FROM comments WHERE id = ?').bind(cid).first<{ likes: number; dislikes: number }>();
    return json({ liked: on && mark === 'like', disliked: on && mark === 'dislike', likes: n?.likes ?? 0, dislikes: n?.dislikes ?? 0 });
  };
  router.post('/api/comments/:id/like', vote('like'));
  router.post('/api/comments/:id/dislike', vote('dislike'));

  router.post('/api/comments/:id/report', async (req, { env }, { id }) => {
    const cid = validId(id);
    if (!cid) throw bad('Некорректный комментарий');
    const u = await requireUser(req, env);
    const b = await body<{ reason?: unknown }>(req);
    if (!['spam', 'offensive', 'spoiler', 'other'].includes(String(b.reason))) throw bad('Выбери причину жалобы');
    const c = await env.DB.prepare("SELECT user_id FROM comments WHERE id = ? AND state = 'visible'").bind(cid).first<{ user_id: number }>();
    if (!c) throw notFound('Комментарий не найден');
    if (c.user_id === u.id) throw bad('Это твой комментарий');
    await limitAction(env, 'comment:report:' + u.id, 20, 86400, 'Дневной лимит жалоб исчерпан');
    const r = await env.DB.prepare('INSERT OR IGNORE INTO comment_reports (comment_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?)').bind(cid, u.id, String(b.reason), now()).run();
    if (!r.meta.changes) throw bad('Жалоба уже отправлена');
    // Несколько независимых жалоб — скрываем до решения модератора
    await env.DB.prepare(`UPDATE comments SET state = 'hidden' WHERE id = ?1 AND state = 'visible' AND (SELECT COUNT(*) FROM comment_reports WHERE comment_id = ?1 AND state = 'open') >= ${AUTO_HIDE}`).bind(cid).run();
    return json({ ok: true });
  });

  /** Лента обсуждений: свежие комментарии по всему сайту. */
  router.get('/api/community/feed', async (req, { env, url }) => {
    const u = await currentUser(req, env), v = u?.id ?? 0;
    const before = intParam(url.searchParams.get('before'), 0, 0, 1e12);
    const rows = await env.DB.prepare(`${COMMENT_SELECT} WHERE c.state = 'visible' AND (?3 = 0 OR c.id < ?3) AND ${LIVE_THREAD} AND ${COMMENT_VISIBLE} ORDER BY c.id DESC LIMIT 31`).bind(v, 0, before).all<CommentRow>();
    const page = rows.results.slice(0, 30);
    return json({ items: page.map((r) => toComment(r, v, false, true)), nextCursor: rows.results.length > 30 ? page[page.length - 1].id : null });
  });

  /** Обсуждения по аниме: тайтлы с комментариями, свежие сверху, с последней репликой. */
  router.get('/api/community/anime', async (req, { env, url }) => {
    const u = await currentUser(req, env), v = u?.id ?? 0;
    const before = intParam(url.searchParams.get('before'), 0, 0, 1e12);
    const rows = await env.DB.prepare(`SELECT g.anime_id, g.n, g.last_at, c.anime_url, c.anime_title, c.body, c.spoiler, p.display_name, p.enabled, p.moderated,
        (SELECT e.poster FROM entries e WHERE e.anime_id = g.anime_id AND e.poster IS NOT NULL LIMIT 1) AS poster
      FROM (SELECT anime_id, COUNT(*) AS n, MAX(id) AS last_id, MAX(created_at) AS last_at FROM comments WHERE state = 'visible' AND anime_id > 0 GROUP BY anime_id) g
      JOIN comments c ON c.id = g.last_id LEFT JOIN social_profiles p ON p.user_id = c.user_id
      WHERE (?1 = 0 OR g.last_at < ?1) AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE b.blocker_id = ?2 AND b.target_id = c.user_id)
      ORDER BY g.last_at DESC LIMIT 31`).bind(before, v).all<any>();
    const page = rows.results.slice(0, 30);
    const items: AnimeDiscussion[] = page.map((r) => {
      const named = r.enabled && !r.moderated;
      const text = r.moderated ? null : r.spoiler ? null : excerpt(r.body, 110);
      return { id: r.anime_id, url: r.anime_url, title: r.anime_title, poster: r.poster ?? null, comments: r.n, lastAt: r.last_at, last: { name: named ? r.display_name : null, text } };
    });
    return json({ items, nextCursor: rows.results.length > 30 ? page[page.length - 1].last_at : null });
  });

  // ---------- Общий чат ----------

  const CHAT_SELECT = `SELECT m.id, m.user_id, m.body, m.state, m.created_at, m.reply_id,
      p.handle, p.display_name, p.avatar, p.enabled, p.moderated, p.badge,
      q.body AS q_body, q.state AS q_state, qp.display_name AS q_name, qp.enabled AS q_enabled, qp.moderated AS q_moderated
    FROM chat_messages m LEFT JOIN social_profiles p ON p.user_id = m.user_id
    LEFT JOIN chat_messages q ON q.id = m.reply_id LEFT JOIN social_profiles qp ON qp.user_id = q.user_id`;
  const CHAT_VISIBLE = `COALESCE(p.moderated, 0) = 0 AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE b.blocker_id = ?1 AND b.target_id = m.user_id)`;
  const toChat = (r: any, viewer: number): ChatMessage => ({
    id: r.id,
    author: toAuthor(r),
    body: r.state === 'visible' ? r.body : '',
    state: r.state === 'visible' ? 'visible' : 'deleted',
    createdAt: r.created_at,
    mine: r.user_id === viewer,
    reply: r.reply_id ? { id: r.reply_id, name: r.q_enabled && !r.q_moderated ? r.q_name : null, text: r.q_state === 'visible' && !r.q_moderated ? excerpt(r.q_body, 90) : null } : null,
  });

  /** Сообщения чата: последние 50, ?after=id — только новые (для опроса), ?before=id — более ранние. */
  router.get('/api/chat', async (req, { env, url }) => {
    const u = await currentUser(req, env), v = u?.id ?? 0;
    const after = intParam(url.searchParams.get('after'), 0, 0, 1e12);
    const before = intParam(url.searchParams.get('before'), 0, 0, 1e12);
    const rows = after
      ? await env.DB.prepare(`${CHAT_SELECT} WHERE m.id > ?2 AND ${CHAT_VISIBLE} ORDER BY m.id LIMIT 100`).bind(v, after).all<any>()
      : await env.DB.prepare(`${CHAT_SELECT} WHERE (?2 = 0 OR m.id < ?2) AND ${CHAT_VISIBLE} ORDER BY m.id DESC LIMIT 51`).bind(v, before).all<any>();
    const list = after ? rows.results : rows.results.slice(0, 50).reverse();
    const more = !after && rows.results.length > 50;
    const p = u ? await ownProfile(env, u.id) : null;
    return json({ items: list.map((r) => toChat(r, v)), hasMore: more, me: commenterState(u, p) });
  });

  router.post('/api/chat', async (req, { env }) => {
    const { u } = await requireAuthor(req, env);
    const b = await body<{ body?: unknown; replyId?: unknown }>(req);
    const text = cleanBody(b.body, CHAT_MAX);
    if (!text) throw bad(`Сообщение: от 1 до ${CHAT_MAX} символов`);
    if (hasLink(text) && (await accountAge(env, u.id)) < LINK_AGE) throw bad('Ссылки можно оставлять через три дня после регистрации');
    let replyId: number | null = null;
    if (b.replyId !== undefined && b.replyId !== null) {
      replyId = typeof b.replyId === 'number' && Number.isSafeInteger(b.replyId) && b.replyId > 0 ? b.replyId : null;
      if (!replyId || !(await env.DB.prepare("SELECT 1 FROM chat_messages WHERE id = ? AND state = 'visible'").bind(replyId).first())) throw notFound('Сообщение, на которое ты отвечаешь, удалено');
    }
    await limitAction(env, 'chat:min:' + u.id, 8, 60, 'Не так быстро: подожди немного');
    await limitAction(env, 'chat:day:' + u.id, 400, 86400, 'Дневной лимит сообщений в чате исчерпан');
    const dup = await env.DB.prepare('SELECT 1 FROM chat_messages WHERE user_id = ? AND body = ? AND created_at > ?').bind(u.id, text, now() - 120).first();
    if (dup) throw new HttpError(409, 'Такое сообщение уже отправлено');
    const r = await env.DB.prepare('INSERT INTO chat_messages (user_id, body, reply_id, created_at) VALUES (?, ?, ?, ?)').bind(u.id, text, replyId, now()).run();
    const row = await env.DB.prepare(`${CHAT_SELECT} WHERE m.id = ?2`).bind(u.id, Number(r.meta.last_row_id)).first<any>();
    return json({ message: toChat(row, u.id) });
  });

  router.del('/api/chat/:id', async (req, { env }, { id }) => {
    const mid = validId(id);
    if (!mid) throw bad('Некорректное сообщение');
    const u = await requireUser(req, env);
    const r = isAdmin(u)
      ? await env.DB.prepare("UPDATE chat_messages SET state = 'deleted' WHERE id = ? AND state = 'visible'").bind(mid).run()
      : await env.DB.prepare("UPDATE chat_messages SET state = 'deleted' WHERE id = ? AND user_id = ? AND state = 'visible'").bind(mid, u.id).run();
    if (!r.meta.changes) throw notFound('Сообщение не найдено');
    return json({ ok: true });
  });

  /** Обсуждаемое: тайтлы с наибольшим числом комментариев за неделю. */
  router.get('/api/community/hot', async (_req, { env }) => {
    const rows = await env.DB.prepare("SELECT anime_id AS id, anime_url AS url, anime_title AS title, COUNT(*) AS n FROM comments WHERE state = 'visible' AND anime_id > 0 AND created_at > ? GROUP BY anime_id ORDER BY n DESC LIMIT 10").bind(now() - 7 * 86400).all<{ id: number; url: string; title: string; n: number }>();
    return json({ items: rows.results });
  });

  router.get('/api/social/profiles/:handle/comments', async (req, { env, url }, { handle }) => {
    const p = await visibleProfile(env, handle);
    const u = await currentUser(req, env), v = u?.id ?? 0;
    const before = intParam(url.searchParams.get('before'), 0, 0, 1e12);
    const rows = await env.DB.prepare(`${COMMENT_SELECT} WHERE c.user_id = ?3 AND c.state = 'visible' AND (?4 = 0 OR c.id < ?4) AND ${LIVE_THREAD} AND ${COMMENT_VISIBLE} ORDER BY c.id DESC LIMIT 21`).bind(v, 0, p.user_id, before).all<CommentRow>();
    const page = rows.results.slice(0, 20);
    return json({ items: page.map((r) => toComment(r, v, false, true)), nextCursor: rows.results.length > 20 ? page[page.length - 1].id : null });
  });

  /** Друзья — взаимные подписки (заявка в одну сторону — ещё не дружба). */
  router.get('/api/social/profiles/:handle/friends', async (_req, { env }, { handle }) => {
    const p = await visibleProfile(env, handle);
    const rows = await env.DB.prepare(`SELECT s.handle, s.display_name, s.avatar, s.banner, s.badge, s.enabled, s.moderated FROM social_follows f
      JOIN social_follows b ON b.follower_id = f.target_id AND b.target_id = f.follower_id
      JOIN social_profiles s ON s.user_id = f.target_id
      WHERE f.follower_id = ? AND s.enabled = 1 AND s.moderated = 0 ORDER BY MAX(f.created_at, b.created_at) DESC LIMIT 300`).bind(p.user_id).all<any>();
    return json({ items: rows.results.flatMap((r) => { const a = toAuthor(r); return a ? [{ ...a, banner: r.banner ?? null }] : []; }) });
  });

  // ---------- Личные сообщения ----------

  router.get('/api/community/counts', async (req, { env }) => { const u = await requireUser(req, env); await touchSession(req, env).catch(() => {}); return json(await counts(env, u)); });

  router.get('/api/dm', async (req, { env }) => {
    const u = await requireUser(req, env);
    const rows = await env.DB.prepare(`SELECT t.*, p.handle, p.display_name, p.avatar, p.enabled, p.moderated, m.body AS m_body, m.sender_id AS m_sender, m.deleted AS m_deleted, m.created_at AS m_at,
      (SELECT COUNT(*) FROM dm_messages x WHERE x.thread_id = t.id AND x.sender_id <> ?1 AND x.deleted = 0 AND x.id > CASE WHEN t.user_lo = ?1 THEN MAX(t.lo_read, t.lo_cleared) ELSE MAX(t.hi_read, t.hi_cleared) END) AS unread
      FROM dm_threads t JOIN social_profiles p ON p.user_id = CASE WHEN t.user_lo = ?1 THEN t.user_hi ELSE t.user_lo END
      LEFT JOIN dm_messages m ON m.id = t.last_id
      WHERE (t.user_lo = ?1 OR t.user_hi = ?1) AND t.last_id > CASE WHEN t.user_lo = ?1 THEN t.lo_cleared ELSE t.hi_cleared END
      AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE b.blocker_id = ?1 AND b.target_id = p.user_id)
      ORDER BY t.last_at DESC LIMIT 100`).bind(u.id).all<any>();
    const items: DmThread[] = rows.results.flatMap((r) => {
      const peer = toAuthor(r);
      if (!peer) return [];
      return [{ peer, unread: r.unread, lastAt: r.last_at, last: r.m_at ? { body: r.m_deleted ? '' : excerpt(r.m_body, 80), mine: r.m_sender === u.id, at: r.m_at, deleted: !!r.m_deleted, read: (r.user_lo === u.id ? r.hi_read : r.lo_read) >= r.last_id } : null }];
    });
    return json({ items });
  });

  router.get('/api/dm/:handle', async (req, { env, url }, { handle }) => {
    const u = await requireUser(req, env);
    const peer = await visibleProfile(env, handle);
    if (peer.user_id === u.id) throw bad('Это твой профиль');
    const [mine, t] = await Promise.all([ownProfile(env, u.id), threadOf(env, u.id, peer.user_id)]);
    const before = intParam(url.searchParams.get('before'), 0, 0, 1e12);
    let messages: DmMessage[] = [], nextCursor: number | null = null;
    if (t) {
      const s = side(t, u.id);
      const rows = await env.DB.prepare('SELECT id, sender_id, body, deleted, created_at FROM dm_messages WHERE thread_id = ? AND id > ? AND (? = 0 OR id < ?) ORDER BY id DESC LIMIT 51').bind(t.id, s.cleared, before, before).all<any>();
      const page = rows.results.slice(0, 50);
      nextCursor = rows.results.length > 50 ? page[page.length - 1].id : null;
      messages = page.reverse().map((m) => ({ id: m.id, mine: m.sender_id === u.id, body: m.deleted ? '' : m.body, deleted: !!m.deleted, at: m.created_at }));
      if (!before && t.last_id > s.read) await env.DB.prepare(`UPDATE dm_threads SET ${s.readCol} = ? WHERE id = ?`).bind(t.last_id, t.id).run();
    }
    const reason = await sendCheck(env, u, mine, peer, t);
    const res: DmConversation = { peer: { ...toAuthor(peer)!, dmPolicy: peer.dm_policy }, canSend: !reason, reason, messages, nextCursor, peerRead: t ? side(t, peer.user_id).read : 0 };
    return json(res);
  });

  router.post('/api/dm/:handle', async (req, { env }, { handle }) => {
    const { u, p: mine } = await requireAuthor(req, env);
    const peer = await visibleProfile(env, handle);
    const b = await body<{ body?: unknown }>(req);
    const text = cleanBody(b.body, MESSAGE_MAX);
    if (!text) throw bad(`Сообщение: от 1 до ${MESSAGE_MAX} символов`);
    let t = await threadOf(env, u.id, peer.user_id);
    const reason = await sendCheck(env, u, mine, peer, t);
    if (reason) throw new HttpError(403, reason);
    if (hasLink(text) && (await accountAge(env, u.id)) < LINK_AGE) throw bad('Ссылки можно отправлять через три дня после регистрации');
    await limitAction(env, 'dm:min:' + u.id, 15, 60, 'Не так быстро: подожди минуту');
    await limitAction(env, 'dm:day:' + u.id, 400, 86400, 'Дневной лимит сообщений исчерпан');
    const [lo, hi] = pair(u.id, peer.user_id);
    if (!t) {
      await limitAction(env, 'dm:new:' + u.id, 20, 86400, 'Сегодня начато слишком много новых диалогов');
      await env.DB.prepare('INSERT OR IGNORE INTO dm_threads (user_lo, user_hi, last_at) VALUES (?, ?, ?)').bind(lo, hi, now()).run();
      t = (await threadOf(env, u.id, peer.user_id))!;
    }
    const at = now();
    const r = await env.DB.prepare('INSERT INTO dm_messages (thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)').bind(t.id, u.id, text, at).run();
    const mid = Number(r.meta.last_row_id);
    const s = side(t, u.id);
    await env.DB.prepare(`UPDATE dm_threads SET last_id = MAX(last_id, ?1), last_at = ?2, ${s.readCol} = MAX(${s.readCol}, ?1) WHERE id = ?3`).bind(mid, at, t.id).run();
    const msg: DmMessage = { id: mid, mine: true, body: text, deleted: false, at };
    return json({ message: msg });
  });

  /** Скрыть переписку у себя: собеседник её по-прежнему видит. */
  router.del('/api/dm/:handle', async (req, { env }, { handle }) => {
    const u = await requireUser(req, env);
    const h = publicHandle(handle);
    if (!h) throw bad('Некорректный профиль');
    const p = await env.DB.prepare('SELECT user_id FROM social_profiles WHERE handle = ?').bind(h).first<{ user_id: number }>();
    const t = p ? await threadOf(env, u.id, p.user_id) : null;
    if (t) await env.DB.prepare(`UPDATE dm_threads SET ${side(t, u.id).clearCol} = last_id, ${side(t, u.id).readCol} = last_id WHERE id = ?`).bind(t.id).run();
    return json({ ok: true });
  });

  /** Удалить своё сообщение у обоих. */
  router.del('/api/dm/messages/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const mid = validId(id);
    if (!mid) throw bad('Некорректное сообщение');
    const r = await env.DB.prepare("UPDATE dm_messages SET deleted = 1, body = '' WHERE id = ? AND sender_id = ? AND deleted = 0").bind(mid, u.id).run();
    if (!r.meta.changes) throw notFound('Сообщение не найдено');
    return json({ ok: true });
  });

  router.post('/api/dm/messages/:id/report', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const mid = validId(id);
    if (!mid) throw bad('Некорректное сообщение');
    const m = await env.DB.prepare('SELECT m.id, m.sender_id, m.body FROM dm_messages m JOIN dm_threads t ON t.id = m.thread_id WHERE m.id = ? AND m.deleted = 0 AND (t.user_lo = ?2 OR t.user_hi = ?2)').bind(mid, u.id).first<{ id: number; sender_id: number; body: string }>();
    if (!m || m.sender_id === u.id) throw notFound('Сообщение не найдено');
    await limitAction(env, 'dm:report:' + u.id, 20, 86400, 'Дневной лимит жалоб исчерпан');
    const r = await env.DB.prepare('INSERT OR IGNORE INTO dm_reports (message_id, reporter_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(m.id, u.id, m.sender_id, m.body, now()).run();
    if (!r.meta.changes) throw bad('Жалоба уже отправлена');
    return json({ ok: true });
  });

  // ---------- Уведомления ----------

  router.get('/api/notifications', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const before = intParam(url.searchParams.get('before'), 0, 0, 1e12);
    const rows = await env.DB.prepare(`SELECT n.id, n.kind, n.created_at, n.seen, n.data, n.actor_id, n.anime_id,
        p.handle, p.display_name, p.avatar, p.enabled, p.moderated,
        c.id AS c_id, c.body AS c_body, c.state AS c_state, c.anime_id AS c_anime, c.anime_url, c.anime_title,
        po.id AS po_id, po.title AS po_title, po.state AS po_state, cp.state AS cp_state,
        EXISTS (SELECT 1 FROM social_follows f WHERE f.follower_id = ?1 AND f.target_id = n.actor_id) AS i_follow,
        EXISTS (SELECT 1 FROM social_follows f WHERE f.follower_id = n.actor_id AND f.target_id = ?1) AS they_follow
      FROM notices n LEFT JOIN social_profiles p ON p.user_id = n.actor_id
      LEFT JOIN comments c ON c.id = n.comment_id LEFT JOIN posts po ON po.id = n.post_id LEFT JOIN posts cp ON c.anime_id < 0 AND cp.id = -c.anime_id
      WHERE n.user_id = ?1 AND (?2 = 0 OR n.id < ?2) AND (n.actor_id IS NULL OR NOT EXISTS (SELECT 1 FROM social_blocks b WHERE b.blocker_id = ?1 AND b.target_id = n.actor_id))
      AND (n.kind <> 'room_invite' OR NOT EXISTS (SELECT 1 FROM social_blocks b WHERE b.blocker_id = n.actor_id AND b.target_id = ?1))
      ORDER BY n.id DESC LIMIT 41`).bind(u.id, before).all<any>();
    const page = rows.results.slice(0, 40);
    const items: Notice[] = page.flatMap((r): Notice[] => {
      const actor = r.actor_id ? toAuthor(r) : null;
      if (r.actor_id && !actor) return [];
      if ((r.kind === 'reply' || r.kind === 'like' || r.kind === 'post_comment') && (!r.c_id || r.c_state !== 'visible')) return [];
      if (r.c_anime < 0 && r.cp_state !== 'visible') return []; // публикацию удалили — её обсуждение больше не показываем
      if ((r.kind === 'post_like' || r.kind === 'news') && (!r.po_id || r.po_state !== 'visible')) return [];
      let data: any = {};
      try { data = JSON.parse(r.data || '{}') ?? {}; } catch { /* битые данные */ }
      return [{
        id: r.id, kind: r.kind, actor, at: r.created_at, seen: !!r.seen,
        comment: r.c_id ? { id: r.c_id, excerpt: excerpt(r.c_body, 140), anime: { id: r.c_anime, url: r.anime_url, title: r.anime_title } } : null,
        post: r.po_id ? { id: r.po_id, title: r.po_title } : null,
        anime: data.anime && typeof data.anime.url === 'string' ? { url: data.anime.url, title: String(data.anime.title ?? ''), poster: typeof data.anime.poster === 'string' ? data.anime.poster : null } : null,
        data: { roomCode: r.kind === 'room_invite' && typeof data.roomCode === 'string' && /^[a-z0-9]{8}$/.test(data.roomCode) ? data.roomCode : undefined, episode: typeof data.episode === 'number' ? data.episode : undefined, count: typeof data.count === 'number' ? data.count : undefined, note: typeof data.note === 'string' ? data.note.slice(0, 140) : undefined, achievement: data.achievement && typeof data.achievement.title === 'string' ? data.achievement : undefined },
        state: r.kind === 'follow' ? (r.i_follow && r.they_follow ? 'friends' : r.they_follow ? 'pending' : null) : null,
      }];
    });
    return json({ items, nextCursor: rows.results.length > 40 ? page[page.length - 1].id : null });
  });

  router.get('/api/me/notify-prefs', async (req, { env }) => {
    const u = await requireUser(req, env);
    const r = await env.DB.prepare('SELECT notify_prefs FROM users WHERE id = ?').bind(u.id).first<{ notify_prefs: string | null }>();
    return json({ prefs: readNotifyPrefs(r?.notify_prefs) });
  });
  router.put('/api/me/notify-prefs', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = (await body(req)) as any;
    const cur = readNotifyPrefs((await env.DB.prepare('SELECT notify_prefs FROM users WHERE id = ?').bind(u.id).first<{ notify_prefs: string | null }>())?.notify_prefs);
    // Можно прислать только изменённые поля — остальное берём из текущих настроек
    const p = b && typeof b === 'object' ? validNotifyPrefs({ ...cur, ...b, types: { ...cur.types, ...(b.types ?? {}) }, quiet: { ...cur.quiet, ...(b.quiet ?? {}) } }) : null;
    if (!p) throw bad('Некорректные настройки уведомлений');
    await env.DB.prepare('UPDATE users SET notify_prefs = ? WHERE id = ?').bind(JSON.stringify(p), u.id).run();
    return json({ prefs: p });
  });

  router.post('/api/notifications/seen', async (req, { env }) => {
    const u = await requireUser(req, env);
    await env.DB.prepare('UPDATE notices SET seen = 1 WHERE user_id = ? AND seen = 0').bind(u.id).run();
    return json({ ok: true });
  });

  router.del('/api/notifications/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const n = validId(id);
    if (!n) throw bad('Некорректное уведомление');
    await env.DB.prepare('DELETE FROM notices WHERE id = ? AND user_id = ?').bind(n, u.id).run();
    return json({ ok: true });
  });

  router.del('/api/notifications', async (req, { env }) => {
    const u = await requireUser(req, env);
    await env.DB.prepare('DELETE FROM notices WHERE user_id = ?').bind(u.id).run();
    return json({ ok: true });
  });

  /** Свежие непрочитанные для всплывающих окон (после времени since). */
  router.get('/api/notifications/fresh', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const since = intParam(url.searchParams.get('since'), 0, 0, 1e12);
    const rows = await env.DB.prepare(`SELECT n.id, n.kind, n.data, p.display_name, c.anime_url, po.id AS po_id, po.title AS po_title, p.handle
      FROM notices n LEFT JOIN social_profiles p ON p.user_id = n.actor_id LEFT JOIN comments c ON c.id = n.comment_id LEFT JOIN posts po ON po.id = n.post_id
      WHERE n.user_id = ?1 AND n.seen = 0 AND n.id > ?2
      AND (n.kind <> 'room_invite' OR (p.enabled = 1 AND p.moderated = 0 AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.blocker_id = ?1 AND b.target_id = n.actor_id) OR (b.blocker_id = n.actor_id AND b.target_id = ?1))))
      ORDER BY n.id DESC LIMIT 5`).bind(u.id, since).all<any>();
    return json({ items: rows.results.map((r) => { let d: any = {}; try { d = JSON.parse(r.data || '{}'); } catch { /* пусто */ } return { id: r.id, kind: r.kind, actor: r.display_name ?? null, handle: r.handle ?? null, animeUrl: r.anime_url ?? d.anime?.url ?? null, animeTitle: d.anime?.title ?? null, episode: d.episode ?? null, achievement: d.achievement?.title ?? null, roomCode: r.kind === 'room_invite' && typeof d.roomCode === 'string' && /^[a-z0-9]{8}$/.test(d.roomCode) ? d.roomCode : null, post: r.po_id ? { id: r.po_id, title: r.po_title } : null }; }) });
  });

  // ---------- Модерация ----------

  router.get('/api/admin/community-reports', async (req, { env }) => {
    const u = await requireUser(req, env);
    if (!isAdmin(u)) throw new HttpError(403, 'Только для админа');
    const [c, m, ps] = await Promise.all([
      env.DB.prepare(`SELECT c.id, MIN(r.reason) AS reason, CASE WHEN SUM(r.state = 'open') > 0 THEN 'open' ELSE MAX(r.state) END AS state, c.body, c.state AS c_state, c.anime_id, c.anime_url, c.anime_title, COUNT(*) AS n, MAX(r.created_at) AS at,
        p.handle, p.display_name, p.avatar, p.enabled, p.moderated
        FROM comment_reports r JOIN comments c ON c.id = r.comment_id LEFT JOIN social_profiles p ON p.user_id = c.user_id
        GROUP BY c.id ORDER BY SUM(r.state = 'open') > 0 DESC, at DESC LIMIT 100`).all<any>(),
      env.DB.prepare(`SELECT r.id, r.state, r.body, r.created_at AS at, m.deleted, p.handle, p.display_name, p.avatar, p.enabled, p.moderated
        FROM dm_reports r JOIN dm_messages m ON m.id = r.message_id LEFT JOIN social_profiles p ON p.user_id = r.sender_id
        ORDER BY r.state = 'open' DESC, r.created_at DESC LIMIT 100`).all<any>(),
      env.DB.prepare(`SELECT n.id, MIN(r.reason) AS reason, CASE WHEN SUM(r.state = 'open') > 0 THEN 'open' ELSE 'resolved' END AS state, n.title, n.body, n.state AS n_state, COUNT(*) AS cnt, MAX(r.created_at) AS at,
        p.handle, p.display_name, p.avatar FROM post_reports r JOIN posts n ON n.id = r.post_id LEFT JOIN social_profiles p ON p.user_id = n.user_id
        GROUP BY n.id ORDER BY SUM(r.state = 'open') > 0 DESC, at DESC LIMIT 100`).all<any>(),
    ]);
    const items: CommunityReport[] = [
      ...c.results.map((r) => ({ id: r.id, type: 'comment' as const, reason: r.reason, state: r.state, body: r.body, author: toAuthor({ ...r, enabled: 1, moderated: 0 }), anime: { id: r.anime_id, url: r.anime_url, title: r.anime_title }, reports: r.n, createdAt: r.at, targetState: r.c_state })),
      ...ps.results.map((r) => ({ id: r.id, type: 'post' as const, reason: r.reason, state: r.state, body: r.title + ' — ' + excerpt(r.body, 300), author: toAuthor({ ...r, enabled: 1, moderated: 0 }), anime: null, reports: r.cnt, createdAt: r.at, targetState: r.n_state })),
      ...m.results.map((r) => ({ id: r.id, type: 'message' as const, reason: 'message', state: r.state, body: r.body, author: toAuthor({ ...r, enabled: 1, moderated: 0 }), anime: null, reports: 1, createdAt: r.at, targetState: r.deleted ? 'deleted' : 'visible' })),
    ].sort((a, b) => Number(b.state === 'open') - Number(a.state === 'open') || b.createdAt - a.createdAt);
    return json({ items });
  });

  router.post('/api/admin/community-reports/:type/:id', async (req, { env }, { type, id }) => {
    const u = await requireUser(req, env);
    if (!isAdmin(u)) throw new HttpError(403, 'Только для админа');
    const rid = validId(id), b = await body<{ action?: unknown }>(req);
    if (!rid || !['hide', 'dismiss', 'restore'].includes(String(b.action))) throw bad('Некорректное действие');
    if (type === 'comment') {
      if (b.action === 'hide') {
        const c = await env.DB.prepare('SELECT parent_id, state FROM comments WHERE id = ?').bind(rid).first<{ parent_id: number | null; state: string }>();
        if (!c) throw notFound('Комментарий не найден');
        const st = [env.DB.prepare("UPDATE comments SET state = 'hidden' WHERE id = ? AND state <> 'deleted'").bind(rid), env.DB.prepare("UPDATE comment_reports SET state = 'hidden' WHERE comment_id = ? AND state = 'open'").bind(rid)];
        if (c.parent_id && c.state === 'visible') st.push(env.DB.prepare('UPDATE comments SET replies = MAX(replies - 1, 0) WHERE id = ?').bind(c.parent_id));
        await env.DB.batch(st);
      } else {
        const c = await env.DB.prepare('SELECT parent_id, state FROM comments WHERE id = ?').bind(rid).first<{ parent_id: number | null; state: string }>();
        if (!c) throw notFound('Комментарий не найден');
        const st = [env.DB.prepare("UPDATE comments SET state = 'visible' WHERE id = ? AND state = 'hidden'").bind(rid), env.DB.prepare("UPDATE comment_reports SET state = 'dismissed' WHERE comment_id = ? AND state IN ('open','hidden')").bind(rid)];
        if (c.parent_id && c.state === 'hidden') st.push(env.DB.prepare('UPDATE comments SET replies = replies + 1 WHERE id = ?').bind(c.parent_id));
        await env.DB.batch(st);
      }
    } else if (type === 'message') {
      if (b.action === 'hide') {
        const r = await env.DB.prepare('SELECT message_id FROM dm_reports WHERE id = ?').bind(rid).first<{ message_id: number }>();
        if (!r) throw notFound('Жалоба не найдена');
        await env.DB.batch([env.DB.prepare("UPDATE dm_messages SET deleted = 1, body = '' WHERE id = ?").bind(r.message_id), env.DB.prepare("UPDATE dm_reports SET state = 'actioned' WHERE message_id = ?").bind(r.message_id)]);
      } else await env.DB.prepare("UPDATE dm_reports SET state = 'dismissed' WHERE id = ? AND state = 'open'").bind(rid).run();
    } else if (type === 'post') {
      await env.DB.batch([
        env.DB.prepare(b.action === 'hide' ? "UPDATE posts SET state = 'hidden' WHERE id = ? AND state <> 'deleted'" : "UPDATE posts SET state = 'visible' WHERE id = ? AND state = 'hidden'").bind(rid),
        env.DB.prepare("UPDATE post_reports SET state = 'resolved' WHERE post_id = ? AND state = 'open'").bind(rid),
      ]);
    } else throw notFound();
    await logMod(env, u.id, `${type}:${b.action}`, `${type} #${rid}`);
    return json({ ok: true });
  });
}

export { notify, requireAuthor, blockedEither, accountAge };
export type { Author };
