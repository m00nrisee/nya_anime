// Новости пользователей: короткие публикации с заголовком, текстом и привязкой к тайтлу.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import type { NewsPost, NewsPage } from '../../shared/news';
import { NEWS_BODY_MAX, NEWS_TITLE_MAX } from '../../shared/news';
import { currentUser, requireUser } from './auth';
import { limitAction } from './auth-limit';
import { cleanBody, hasLink, LINK_AGE, toAuthor } from './community';
import { bad, body, HttpError, json, notFound, now, type Router } from './http';
import { pushMany, pushNotice } from './notices';
import { getAnime } from './yani';

const validId = (v: string) => (/^\d{1,12}$/.test(v) && Number(v) > 0 ? Number(v) : null);
const REASONS = new Set(['spam', 'offensive', 'spoiler', 'other']);
const PAGE = 20;
const AUTO_HIDE = 3;

/** ?1 — зритель (0 для гостя). Скрываем авторов, заблокированных зрителем, и закрытые профили. */
const SELECT = `SELECT n.*, p.handle, p.display_name, p.avatar, p.enabled, p.moderated,
  EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = n.id AND l.user_id = ?1) AS liked
  FROM posts n JOIN social_profiles p ON p.user_id = n.user_id`;
const VISIBLE = `n.state = 'visible' AND p.enabled = 1 AND p.moderated = 0
  AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.blocker_id = ?1 AND b.target_id = n.user_id) OR (b.blocker_id = n.user_id AND b.target_id = ?1))`;

function toPost(r: any, viewer: number, full: boolean): NewsPost | null {
  const author = toAuthor(r);
  if (!author) return null;
  return {
    id: r.id, title: r.title, body: full || r.body.length <= 420 ? r.body : r.body.slice(0, 400).replace(/\s\S*$/, '') + '…', truncated: !full && r.body.length > 420,
    author, anime: r.anime_url ? { id: r.anime_id, url: r.anime_url, title: r.anime_title, poster: r.anime_poster } : null,
    likes: r.likes, liked: !!r.liked, mine: r.user_id === viewer, createdAt: r.created_at, editedAt: r.edited_at ?? null,
  };
}

async function author(env: Env, userId: number) {
  const p = await env.DB.prepare('SELECT enabled, moderated FROM social_profiles WHERE user_id = ?').bind(userId).first<{ enabled: number; moderated: number }>();
  if (!p?.enabled) throw new HttpError(403, 'Чтобы публиковать новости, открой профиль');
  if (p.moderated) throw new HttpError(403, 'Профиль скрыт модератором');
}

async function validate(env: Env, userId: number, raw: { title?: unknown; body?: unknown }) {
  const title = cleanBody(raw.title, NEWS_TITLE_MAX), text = cleanBody(raw.body, NEWS_BODY_MAX);
  if (!title || title.length < 3) throw bad(`Заголовок: от 3 до ${NEWS_TITLE_MAX} символов`);
  if (!text || text.length < 10) throw bad(`Текст: от 10 до ${NEWS_BODY_MAX} символов`);
  if (hasLink(title + ' ' + text)) {
    const u = await env.DB.prepare('SELECT created_at FROM users WHERE id = ?').bind(userId).first<{ created_at: number }>();
    if (now() - (u?.created_at ?? now()) < LINK_AGE) throw bad('Ссылки можно добавлять через 3 дня после регистрации');
  }
  return { title, text };
}

export function registerPostRoutes(router: Router<Ctx>) {
  router.get('/api/news', async (req, { env, url }) => {
    const u = await currentUser(req, env);
    const v = u?.id ?? 0;
    const before = validId(url.searchParams.get('before') ?? '') ?? 0;
    const friends = url.searchParams.get('friends') === '1' && v;
    const extra = friends ? ' AND EXISTS (SELECT 1 FROM social_follows f JOIN social_follows g ON g.follower_id = f.target_id AND g.target_id = f.follower_id WHERE f.follower_id = ?1 AND f.target_id = n.user_id)' : '';
    const rows = await env.DB.prepare(`${SELECT} WHERE ${VISIBLE}${extra} AND (?2 = 0 OR n.id < ?2) ORDER BY n.id DESC LIMIT ${PAGE + 1}`).bind(v, before).all<any>();
    const page = rows.results.slice(0, PAGE);
    const res: NewsPage = { items: page.map((r) => toPost(r, v, false)).filter((x): x is NewsPost => !!x), nextCursor: rows.results.length > PAGE ? page[page.length - 1].id : null };
    return json(res);
  });

  router.get('/api/news/:id', async (req, { env }, { id }) => {
    const pid = validId(id);
    if (!pid) throw notFound('Новость не найдена');
    const u = await currentUser(req, env);
    const v = u?.id ?? 0;
    const r = await env.DB.prepare(`${SELECT} WHERE n.id = ?2 AND ${VISIBLE}`).bind(v, pid).first<any>();
    const post = r ? toPost(r, v, true) : null;
    if (!post) throw notFound('Новость не найдена или скрыта');
    return json({ post });
  });

  router.get('/api/social/profiles/:handle/news', async (req, { env, url }, { handle }) => {
    const u = await currentUser(req, env);
    const v = u?.id ?? 0;
    const before = validId(url.searchParams.get('before') ?? '') ?? 0;
    const rows = await env.DB.prepare(`${SELECT} WHERE p.handle = ?3 AND ${VISIBLE} AND (?2 = 0 OR n.id < ?2) ORDER BY n.id DESC LIMIT ${PAGE + 1}`).bind(v, before, handle.toLowerCase()).all<any>();
    const page = rows.results.slice(0, PAGE);
    return json({ items: page.map((r) => toPost(r, v, false)).filter(Boolean), nextCursor: rows.results.length > PAGE ? page[page.length - 1].id : null });
  });

  router.post('/api/news', async (req, { env }) => {
    const u = await requireUser(req, env);
    await author(env, u.id);
    const b = await body<{ title?: unknown; body?: unknown; animeId?: unknown }>(req, 32 * 1024);
    const { title, text } = await validate(env, u.id, b);
    await limitAction(env, 'news:min:' + u.id, 1, 60, 'Не чаще одной новости в минуту');
    await limitAction(env, 'news:day:' + u.id, 5, 86400, 'Не больше пяти новостей в день');
    let anime: { id: number; url: string; title: string; poster: string | null } | null = null;
    if (b.animeId !== undefined && b.animeId !== null) {
      if (typeof b.animeId !== 'number' || !Number.isSafeInteger(b.animeId) || b.animeId < 1) throw bad('Некорректный тайтл');
      const a = await getAnime(b.animeId).catch(() => null);
      if (!a) throw bad('Тайтл не найден');
      anime = { id: a.id, url: a.url, title: a.title, poster: a.poster };
    }
    const r = await env.DB.prepare('INSERT INTO posts (user_id, title, body, anime_id, anime_url, anime_title, anime_poster, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(u.id, title, text, anime?.id ?? null, anime?.url ?? null, anime?.title ?? null, anime?.poster ?? null, now()).run();
    const id = Number(r.meta.last_row_id);
    // Друзьям — уведомление о новости
    const friends = (await env.DB.prepare('SELECT f.target_id AS id FROM social_follows f JOIN social_follows g ON g.follower_id = f.target_id AND g.target_id = f.follower_id WHERE f.follower_id = ? LIMIT 500').bind(u.id).all<{ id: number }>()).results.map((x) => x.id);
    await pushMany(env, friends, { kind: 'news', actorId: u.id, postId: id });
    const row = await env.DB.prepare(`${SELECT} WHERE n.id = ?2`).bind(u.id, id).first<any>();
    return json({ post: toPost(row, u.id, true) });
  });

  router.put('/api/news/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    if (!pid) throw notFound();
    const own = await env.DB.prepare("SELECT user_id FROM posts WHERE id = ? AND state = 'visible'").bind(pid).first<{ user_id: number }>();
    if (!own || own.user_id !== u.id) throw notFound('Новость не найдена');
    await limitAction(env, 'news:edit:' + u.id, 30, 3600, 'Слишком много правок, попробуй позже');
    const { title, text } = await validate(env, u.id, await body(req, 32 * 1024));
    await env.DB.prepare('UPDATE posts SET title = ?, body = ?, edited_at = ? WHERE id = ?').bind(title, text, now(), pid).run();
    const row = await env.DB.prepare(`${SELECT} WHERE n.id = ?2`).bind(u.id, pid).first<any>();
    return json({ post: toPost(row, u.id, true) });
  });

  /** Автор удаляет; администратор скрывает. */
  router.del('/api/news/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    if (!pid) throw notFound();
    const p = await env.DB.prepare('SELECT user_id FROM posts WHERE id = ?').bind(pid).first<{ user_id: number }>();
    if (!p) throw notFound();
    if (p.user_id === u.id) await env.DB.prepare("UPDATE posts SET state = 'deleted' WHERE id = ?").bind(pid).run();
    else if (u.role === 'admin') await env.DB.prepare("UPDATE posts SET state = 'hidden' WHERE id = ?").bind(pid).run();
    else throw new HttpError(403, 'Можно удалить только свою новость');
    return json({ ok: true });
  });

  router.post('/api/news/:id/like', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    if (!pid) throw notFound();
    const p = await env.DB.prepare(`${SELECT} WHERE n.id = ?2 AND ${VISIBLE}`).bind(u.id, pid).first<any>();
    if (!p) throw notFound('Новость не найдена');
    if (p.user_id === u.id) throw bad('Свою новость отметить нельзя');
    await limitAction(env, 'news:like:' + u.id, 120, 3600, 'Слишком много отметок, попробуй позже');
    const del = await env.DB.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').bind(pid, u.id).run();
    const liked = !del.meta.changes;
    if (liked) await env.DB.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').bind(pid, u.id, now()).run();
    await env.DB.prepare('UPDATE posts SET likes = (SELECT COUNT(*) FROM post_likes WHERE post_id = ?1) WHERE id = ?1').bind(pid).run();
    if (liked) await pushNotice(env, { userId: p.user_id, kind: 'post_like', actorId: u.id, postId: pid });
    const r = await env.DB.prepare('SELECT likes FROM posts WHERE id = ?').bind(pid).first<{ likes: number }>();
    return json({ liked, likes: r?.likes ?? 0 });
  });

  router.post('/api/news/:id/report', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    const b = await body<{ reason?: unknown }>(req);
    if (!pid || !REASONS.has(String(b.reason))) throw bad('Укажи причину жалобы');
    await limitAction(env, 'news:report:' + u.id, 20, 86400, 'Слишком много жалоб за день');
    await env.DB.prepare('INSERT OR IGNORE INTO post_reports (post_id, reporter_id, reason, created_at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM posts WHERE id = ?1 AND user_id <> ?2)').bind(pid, u.id, b.reason, now()).run();
    // Три жалобы — новость скрывается до решения модератора
    await env.DB.prepare(`UPDATE posts SET state = 'hidden' WHERE id = ?1 AND state = 'visible' AND (SELECT COUNT(*) FROM post_reports WHERE post_id = ?1 AND state = 'open') >= ${AUTO_HIDE}`).bind(pid).run();
    return json({ ok: true });
  });
}
