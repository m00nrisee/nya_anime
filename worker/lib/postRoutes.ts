// Публикации: новости пользователей, официальные новости модерации, рецензии и статьи по аниме.
import { assertCanWrite, newbieLimit } from './moderation';
import type { Ctx } from '../routes';
import type { Env } from '../env';
import type { NewsPost, NewsPage, OfficialTag, PostKind, ReviewsPage } from '../../shared/news';
import { ARTICLE_MIN, bodyMax, imageKeys, imgUrl, NEWS_TITLE_MAX, OFFICIAL_TAGS, POST_IMAGE_MAX_BYTES, POST_IMAGE_MAX_SIDE, POST_IMAGE_PATH, POST_IMAGES_MAX, POST_KINDS, REVIEW_MIN, stripImages } from '../../shared/news';
import { checkImage, fromBase64, toBase64 } from './avatar';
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

/** ?1 — зритель (0 для гостя). Скрываем авторов, заблокированных зрителем, и закрытые профили.
 *  Официальные новости публикует модерация от имени сайта: им профиль не нужен и блокировки их не прячут. */
const SELECT = `SELECT n.*, p.handle, p.display_name, p.avatar, p.enabled, p.moderated,
  EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = n.id AND l.user_id = ?1) AS liked,
  EXISTS (SELECT 1 FROM post_dislikes d WHERE d.post_id = n.id AND d.user_id = ?1) AS disliked,
  (SELECT COUNT(*) FROM comments c WHERE c.anime_id = -n.id AND c.state = 'visible') AS comments
  FROM posts n LEFT JOIN social_profiles p ON p.user_id = n.user_id`;
const VISIBLE = `n.state = 'visible' AND (n.kind = 'official' OR (p.enabled = 1 AND p.moderated = 0
  AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.blocker_id = ?1 AND b.target_id = n.user_id) OR (b.blocker_id = n.user_id AND b.target_id = ?1))))`;
const OFFICIAL_AUTHOR = { handle: '', displayName: 'Команда Nya', avatar: null };
const randomKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const COVER_RE = /^\/api\/post-images\/([0-9a-f]{32})$/;
const kindOf = (v: unknown): PostKind => (POST_KINDS.includes(v as PostKind) ? (v as PostKind) : 'news');

function toPost(r: any, viewer: number, full: boolean): NewsPost | null {
  const kind = kindOf(r.kind);
  const author = kind === 'official' ? OFFICIAL_AUTHOR : toAuthor(r);
  if (!author) return null;
  return {
    kind, score: kind === 'review' ? r.score ?? null : null, tag: kind === 'official' && r.tag in OFFICIAL_TAGS ? r.tag : null, pinned: !!r.pinned,
    id: r.id, title: r.title, ...bodyOf(r.body, full), cover: r.cover ?? (imageKeys(r.body)[0] ? imgUrl(imageKeys(r.body)[0]) : null), ownCover: !!r.cover,
    author, anime: r.anime_url ? { id: r.anime_id, url: r.anime_url, title: r.anime_title, poster: r.anime_poster } : null,
    likes: kind === 'official' ? 0 : r.likes, liked: kind !== 'official' && !!r.liked, dislikes: kind === 'official' ? 0 : r.dislikes ?? 0, disliked: kind !== 'official' && !!r.disliked, comments: r.comments ?? 0, mine: r.user_id === viewer, createdAt: r.created_at, editedAt: r.edited_at ?? null,
  };
}

/** В ленте — текст без картинок, обрезанный; на странице публикации — целиком. */
function bodyOf(raw: string, full: boolean) {
  if (full) return { body: raw, truncated: false };
  const t = stripImages(raw);
  const cut = t.length > 420;
  return { body: cut ? t.slice(0, 400).replace(/\s\S*$/, '') + '…' : t, truncated: cut || t !== raw };
}

/** Картинки из текста и обложка должны быть загружены на сайт; привязываем их к публикации. */
async function checkImages(env: Env, userId: number, postId: number | null, text: string, cover: unknown): Promise<string | null> {
  const keys = imageKeys(text);
  if (keys.length > POST_IMAGES_MAX) throw bad(`Не больше ${POST_IMAGES_MAX} картинок в одной публикации`);
  let coverUrl: string | null = null;
  if (cover !== undefined && cover !== null && cover !== '') {
    const m = typeof cover === 'string' ? COVER_RE.exec(cover) : null;
    if (!m) throw bad('Некорректная обложка');
    keys.push(m[1]);
    coverUrl = cover as string;
  }
  if (keys.length) {
    const uniq = [...new Set(keys)];
    // Только свои ещё не привязанные картинки или уже стоящие в этой же публикации — чужие вставить нельзя
    const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM post_images WHERE ((post_id IS NULL AND user_id = ?1) OR post_id = ?2) AND key IN (${uniq.map((_, i) => '?' + (i + 3)).join(',')})`).bind(userId, postId ?? -1, ...uniq).first<{ n: number }>();
    if ((r?.n ?? 0) !== uniq.length) throw bad('Картинка не найдена — загрузи её заново');
  }
  return coverUrl;
}
async function attachImages(env: Env, postId: number, text: string, cover: string | null) {
  const keys = [...new Set([...imageKeys(text), ...(cover ? [cover.slice(POST_IMAGE_PATH.length)] : [])])];
  if (keys.length) await env.DB.prepare(`UPDATE post_images SET post_id = ?1 WHERE post_id IS NULL AND key IN (${keys.map((_, i) => '?' + (i + 2)).join(',')})`).bind(postId, ...keys).run();
  // Картинки, убранные из публикации при правке, больше нигде не показываются — удаляем сразу
  await env.DB.prepare(`DELETE FROM post_images WHERE post_id = ?1${keys.length ? ` AND key NOT IN (${keys.map((_, i) => '?' + (i + 2)).join(',')})` : ''}`).bind(postId, ...keys).run();
}

async function author(env: Env, userId: number) {
  const p = await env.DB.prepare('SELECT enabled, moderated FROM social_profiles WHERE user_id = ?').bind(userId).first<{ enabled: number; moderated: number }>();
  if (!p?.enabled) throw new HttpError(403, 'Чтобы публиковать новости, открой профиль');
  if (p.moderated) throw new HttpError(403, 'Профиль скрыт модератором');
  await assertCanWrite(env, userId);
  const r = await env.DB.prepare('SELECT created_at FROM users WHERE id = ?').bind(userId).first<{ created_at: number }>();
  await newbieLimit(env, userId, now() - (r?.created_at ?? now()));
}

async function validate(env: Env, userId: number, raw: { title?: unknown; body?: unknown }, kind: PostKind = 'news') {
  const max = bodyMax(kind);
  const min = kind === 'review' ? REVIEW_MIN : kind === 'article' ? ARTICLE_MIN : 10;
  const title = cleanBody(raw.title, NEWS_TITLE_MAX), text = cleanBody(raw.body, max);
  if (!title || title.length < 3) throw bad(`Заголовок: от 3 до ${NEWS_TITLE_MAX} символов`);
  if (!text || stripImages(text).length < min) throw bad(kind === 'review' ? `Рецензия: от ${REVIEW_MIN} символов — пара предложений о впечатлениях` : kind === 'article' ? `Статья: от ${ARTICLE_MIN} символов` : `Текст: от 10 до ${max} символов`);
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
    const want = url.searchParams.get('kind');
    const kind = want && POST_KINDS.includes(want as PostKind) ? want : '';
    const limit = Math.min(PAGE, Math.max(1, Number(url.searchParams.get('limit')) || PAGE));
    const extra = (friends ? ' AND EXISTS (SELECT 1 FROM social_follows f JOIN social_follows g ON g.follower_id = f.target_id AND g.target_id = f.follower_id WHERE f.follower_id = ?1 AND f.target_id = n.user_id)' : '')
      + (kind ? ' AND n.kind = ?3' : '');
    const rows = await env.DB.prepare(`${SELECT} WHERE ${VISIBLE}${extra} AND (?2 = 0 OR n.id < ?2) ORDER BY n.id DESC LIMIT ${limit + 1}`).bind(...(kind ? [v, before, kind] : [v, before])).all<any>();
    const page = rows.results.slice(0, limit);
    const res: NewsPage = { items: page.map((r) => toPost(r, v, false)).filter((x): x is NewsPost => !!x), nextCursor: rows.results.length > limit ? page[page.length - 1].id : null };
    return json(res);
  });

  /** Рецензии и статьи фанатов по тайтлу, со средней оценкой рецензий. */
  router.get('/api/anime/:id/reviews', async (req, { env, url }, { id }) => {
    const aid = validId(id);
    if (!aid) throw notFound();
    const u = await currentUser(req, env);
    const v = u?.id ?? 0;
    const before = validId(url.searchParams.get('before') ?? '') ?? 0;
    const want = url.searchParams.get('kind');
    const kinds = want === 'review' || want === 'article' ? [want] : ['review', 'article'];
    const [rows, sum, mine] = await Promise.all([
      env.DB.prepare(`${SELECT} WHERE n.anime_id = ?3 AND n.kind IN (${kinds.map((k) => `'${k}'`).join(',')}) AND ${VISIBLE} AND (?2 = 0 OR n.id < ?2) ORDER BY n.likes DESC, n.id DESC LIMIT ${PAGE + 1}`).bind(v, before, aid).all<any>(),
      env.DB.prepare("SELECT SUM(kind = 'review') AS reviews, SUM(kind = 'article') AS articles, AVG(CASE WHEN kind = 'review' THEN score END) AS avg FROM posts WHERE anime_id = ? AND state = 'visible' AND kind IN ('review', 'article')").bind(aid).first<{ reviews: number | null; articles: number | null; avg: number | null }>(),
      v ? env.DB.prepare("SELECT id FROM posts WHERE anime_id = ? AND user_id = ? AND kind = 'review' AND state = 'visible'").bind(aid, v).first<{ id: number }>() : null,
    ]);
    const page = rows.results.slice(0, PAGE);
    const res: ReviewsPage = {
      items: page.map((r) => toPost(r, v, false)).filter((x): x is NewsPost => !!x),
      // Лучшие по отметкам сверху; по тайтлу публикаций немного, хватает одной страницы
      nextCursor: null,
      summary: { reviews: sum?.reviews ?? 0, articles: sum?.articles ?? 0, avg: sum?.avg ? Math.round(sum.avg * 10) / 10 : null },
      mine: mine?.id ?? null,
    };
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
    const rows = await env.DB.prepare(`${SELECT} WHERE p.handle = ?3 AND n.kind <> 'official' AND ${VISIBLE} AND (?2 = 0 OR n.id < ?2) ORDER BY n.id DESC LIMIT ${PAGE + 1}`).bind(v, before, handle.toLowerCase()).all<any>();
    const page = rows.results.slice(0, PAGE);
    return json({ items: page.map((r) => toPost(r, v, false)).filter(Boolean), nextCursor: rows.results.length > PAGE ? page[page.length - 1].id : null });
  });

  router.post('/api/news', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ title?: unknown; body?: unknown; animeId?: unknown; kind?: unknown; score?: unknown; tag?: unknown; cover?: unknown }>(req, 96 * 1024);
    const kind = kindOf(b.kind);
    if (kind === 'official') {
      if (u.role !== 'admin') throw new HttpError(403, 'Официальные новости публикует только модерация');
    } else await author(env, u.id);
    const { title, text } = await validate(env, u.id, b, kind);
    const cover = await checkImages(env, u.id, null, text, b.cover);
    let score: number | null = null, tag: OfficialTag | null = null;
    if (kind === 'review') {
      if (typeof b.score !== 'number' || !Number.isInteger(b.score) || b.score < 1 || b.score > 10) throw bad('Поставь оценку от 1 до 10');
      score = b.score;
      if (b.animeId === undefined || b.animeId === null) throw bad('Рецензия пишется на конкретный тайтл');
    }
    if (kind === 'official') tag = typeof b.tag === 'string' && b.tag in OFFICIAL_TAGS ? (b.tag as OfficialTag) : 'update';
    if (kind === 'official') await limitAction(env, 'news:official:' + u.id, 20, 86400, 'Слишком много официальных новостей за день');
    else if (kind === 'news') {
      await limitAction(env, 'news:min:' + u.id, 1, 60, 'Не чаще одной новости в минуту');
      await limitAction(env, 'news:day:' + u.id, 5, 86400, 'Не больше пяти новостей в день');
    } else {
      await limitAction(env, 'long:min:' + u.id, 1, 300, 'Не чаще одной рецензии или статьи в пять минут');
      await limitAction(env, 'long:day:' + u.id, 5, 86400, 'Не больше пяти рецензий и статей в день');
    }
    if (kind === 'review') {
      const dup = await env.DB.prepare("SELECT id FROM posts WHERE user_id = ? AND anime_id = ? AND kind = 'review' AND state = 'visible'").bind(u.id, b.animeId).first();
      if (dup) throw new HttpError(409, 'Твоя рецензия на этот тайтл уже есть — её можно отредактировать');
    }
    let anime: { id: number; url: string; title: string; poster: string | null } | null = null;
    if (b.animeId !== undefined && b.animeId !== null) {
      if (typeof b.animeId !== 'number' || !Number.isSafeInteger(b.animeId) || b.animeId < 1) throw bad('Некорректный тайтл');
      const a = await getAnime(b.animeId).catch(() => null);
      if (!a) throw bad('Тайтл не найден');
      anime = { id: a.id, url: a.url, title: a.title, poster: a.poster };
    }
    const r = await env.DB.prepare('INSERT INTO posts (user_id, title, body, anime_id, anime_url, anime_title, anime_poster, created_at, kind, score, tag, cover) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(u.id, title, text, anime?.id ?? null, anime?.url ?? null, anime?.title ?? null, anime?.poster ?? null, now(), kind, score, tag, cover).run();
    const id = Number(r.meta.last_row_id);
    await attachImages(env, id, text, cover);
    if (kind === 'official') {
      const row = await env.DB.prepare(`${SELECT} WHERE n.id = ?2`).bind(u.id, id).first<any>();
      return json({ post: toPost(row, u.id, true) });
    }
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
    const own = await env.DB.prepare("SELECT user_id, kind, score, tag, cover FROM posts WHERE id = ? AND state = 'visible'").bind(pid).first<{ user_id: number; kind: string; score: number | null; tag: string | null; cover: string | null }>();
    // Официальную новость правит любой администратор, остальные — только автор
    if (!own || !(own.user_id === u.id || (own.kind === 'official' && u.role === 'admin'))) throw notFound('Публикация не найдена');
    await limitAction(env, 'news:edit:' + u.id, 30, 3600, 'Слишком много правок, попробуй позже');
    const kind = kindOf(own.kind);
    const b = await body<{ title?: unknown; body?: unknown; score?: unknown; tag?: unknown; cover?: unknown }>(req, 96 * 1024);
    const { title, text } = await validate(env, u.id, b, kind);
    // cover не передан — обложка остаётся прежней; null или пустая строка — убрать
    const cover = b.cover === undefined ? (await checkImages(env, u.id, pid, text, null), own.cover) : await checkImages(env, u.id, pid, text, b.cover);
    const score = kind === 'review' && typeof b.score === 'number' && Number.isInteger(b.score) && b.score >= 1 && b.score <= 10 ? b.score : own.score;
    const tag = kind === 'official' && typeof b.tag === 'string' && b.tag in OFFICIAL_TAGS ? b.tag : own.tag;
    await env.DB.prepare('UPDATE posts SET title = ?, body = ?, edited_at = ?, score = ?, tag = ?, cover = ? WHERE id = ?').bind(title, text, now(), score, tag, cover, pid).run();
    await attachImages(env, pid, text, cover);
    const row = await env.DB.prepare(`${SELECT} WHERE n.id = ?2`).bind(u.id, pid).first<any>();
    return json({ post: toPost(row, u.id, true) });
  });

  /** Автор удаляет; администратор скрывает. */
  router.del('/api/news/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    if (!pid) throw notFound();
    const p = await env.DB.prepare('SELECT user_id, kind FROM posts WHERE id = ?').bind(pid).first<{ user_id: number; kind: string }>();
    if (!p) throw notFound();
    if (p.kind === 'official' && u.role === 'admin') await env.DB.prepare("UPDATE posts SET state = 'deleted' WHERE id = ?").bind(pid).run();
    else if (p.user_id === u.id) await env.DB.prepare("UPDATE posts SET state = 'deleted' WHERE id = ?").bind(pid).run();
    else if (u.role === 'admin') await env.DB.prepare("UPDATE posts SET state = 'hidden' WHERE id = ?").bind(pid).run();
    else throw new HttpError(403, 'Можно удалить только свою новость');
    return json({ ok: true });
  });

  /** Загрузка картинки для публикации: обложка или вставка в текст. Тело — сами байты (WebP/JPEG/PNG). */
  router.post('/api/post-images', async (req, { env }) => {
    const u = await requireUser(req, env);
    if (u.role !== 'admin') await author(env, u.id);
    const declared = Number(req.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > POST_IMAGE_MAX_BYTES) throw new HttpError(413, `Картинка слишком большая: до ${POST_IMAGE_MAX_BYTES / 1024} КБ после сжатия`);
    await limitAction(env, 'postimg:' + u.id, 40, 86400, 'Не больше 40 картинок в день');
    const bytes = new Uint8Array(await req.arrayBuffer());
    const c = checkImage(bytes, POST_IMAGE_MAX_BYTES, POST_IMAGE_MAX_SIDE, POST_IMAGE_MAX_SIDE);
    if (!c.ok) throw bad(c.error);
    const key = randomKey();
    await env.DB.prepare('INSERT INTO post_images (key, user_id, mime, data, size, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(key, u.id, c.info.mime, toBase64(bytes), bytes.length, c.info.width, c.info.height, now()).run();
    return json({ key, url: imgUrl(key), width: c.info.width, height: c.info.height });
  });
  router.get('/api/post-images/:key', async (_req, { env }, { key }) => {
    if (!/^[0-9a-f]{32}$/.test(key)) throw notFound('Нет такой картинки');
    const r = await env.DB.prepare('SELECT mime, data FROM post_images WHERE key = ?').bind(key).first<{ mime: string; data: string }>();
    if (!r) throw notFound('Нет такой картинки');
    return new Response(fromBase64(r.data), { headers: { 'content-type': r.mime, 'cache-control': 'public, max-age=31536000, immutable', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'inline', 'x-content-type-options': 'nosniff' } });
  });

  /** Лайк и дизлайк взаимоисключающие: повторное нажатие снимает отметку, другая кнопка — переставляет. */
  const vote = (mark: 'like' | 'dislike') => async (req: Request, { env }: Ctx, { id }: Record<string, string>) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    if (!pid) throw notFound();
    const p = await env.DB.prepare(`${SELECT} WHERE n.id = ?2 AND ${VISIBLE}`).bind(u.id, pid).first<any>();
    if (!p) throw notFound('Новость не найдена');
    if (p.kind === 'official') throw bad('У официальных новостей нет отметок');
    if (p.user_id === u.id) throw bad('Свою публикацию отметить нельзя');
    await limitAction(env, 'news:like:' + u.id, 120, 3600, 'Слишком много отметок, попробуй позже');
    const [mine, other] = mark === 'like' ? ['post_likes', 'post_dislikes'] : ['post_dislikes', 'post_likes'];
    const del = await env.DB.prepare(`DELETE FROM ${mine} WHERE post_id = ? AND user_id = ?`).bind(pid, u.id).run();
    const on = !del.meta.changes;
    if (on) await env.DB.batch([
      env.DB.prepare(`DELETE FROM ${other} WHERE post_id = ? AND user_id = ?`).bind(pid, u.id),
      env.DB.prepare(`INSERT OR IGNORE INTO ${mine} (post_id, user_id, created_at) VALUES (?, ?, ?)`).bind(pid, u.id, now()),
    ]);
    await env.DB.prepare('UPDATE posts SET likes = (SELECT COUNT(*) FROM post_likes WHERE post_id = ?1), dislikes = (SELECT COUNT(*) FROM post_dislikes WHERE post_id = ?1) WHERE id = ?1').bind(pid).run();
    if (on && mark === 'like') await pushNotice(env, { userId: p.user_id, kind: 'post_like', actorId: u.id, postId: pid });
    const r = await env.DB.prepare('SELECT likes, dislikes FROM posts WHERE id = ?').bind(pid).first<{ likes: number; dislikes: number }>();
    return json({ liked: on && mark === 'like', disliked: on && mark === 'dislike', likes: r?.likes ?? 0, dislikes: r?.dislikes ?? 0 });
  };
  router.post('/api/news/:id/like', vote('like'));
  router.post('/api/news/:id/dislike', vote('dislike'));

  router.post('/api/news/:id/report', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const pid = validId(id);
    const b = await body<{ reason?: unknown }>(req);
    if (!pid || !REASONS.has(String(b.reason))) throw bad('Укажи причину жалобы');
    await limitAction(env, 'news:report:' + u.id, 20, 86400, 'Слишком много жалоб за день');
    await env.DB.prepare("INSERT OR IGNORE INTO post_reports (post_id, reporter_id, reason, created_at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM posts WHERE id = ?1 AND user_id <> ?2 AND kind <> 'official')").bind(pid, u.id, b.reason, now()).run();
    // Три жалобы — новость скрывается до решения модератора
    await env.DB.prepare(`UPDATE posts SET state = 'hidden' WHERE id = ?1 AND state = 'visible' AND (SELECT COUNT(*) FROM post_reports WHERE post_id = ?1 AND state = 'open') >= ${AUTO_HIDE}`).bind(pid).run();
    return json({ ok: true });
  });
}
