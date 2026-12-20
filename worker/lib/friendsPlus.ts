// Советы друзей и персонажи для тир-листов.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import { requireUser } from './auth';
import { limitAction } from './auth-limit';
import { HttpError, bad, body, json, notFound, now, type Router } from './http';
import { blockedEither, requireAuthor } from './communityRoutes';
import { cleanBody, toAuthor } from './community';
import { pushNotice } from './notices';
import { publicHandle } from './social';
import { getAnime } from './yani';
import { upsertEntry } from './entries';
import { SHIKI } from './shikimori';

export const REC_NOTE_MAX = 140;
const validId = (v: string) => (/^\d{1,12}$/.test(v) && Number(v) > 0 ? Number(v) : null);

/** Персонаж Shikimori → элемент тир-листа. Без картинки — пропускаем. */
export function parseRoles(raw: unknown, animeUrl: string) {
  const out: { id: number; url: string; title: string; poster: string; main: boolean }[] = [];
  const seen = new Set<number>();
  for (const r of Array.isArray(raw) ? raw : []) {
    const c = r?.character;
    const id = typeof c?.id === 'number' && Number.isSafeInteger(c.id) && c.id > 0 ? c.id : 0;
    const img = typeof c?.image?.original === 'string' ? c.image.original.split('?')[0] : '';
    if (!id || seen.has(id) || !/^\/system\/characters\/original\/\d+\.(jpg|jpeg|png|webp)$/.test(img)) continue;
    seen.add(id);
    const main = Array.isArray(r.roles) && r.roles.includes('Main');
    out.push({ id, url: animeUrl, title: String(c.russian || c.name || '').trim().slice(0, 120) || 'Персонаж', poster: SHIKI + img, main });
  }
  return out.sort((a, b) => Number(b.main) - Number(a.main)).slice(0, 60);
}

export function registerFriendsPlus(router: Router<Ctx>) {
  // ---------- Советы друзей ----------
  router.post('/api/recs', async (req, { env }) => {
    const { u } = await requireAuthor(req, env);
    const b = await body<{ handle?: unknown; animeId?: unknown; note?: unknown }>(req);
    const h = publicHandle(b.handle);
    const animeId = typeof b.animeId === 'number' && Number.isSafeInteger(b.animeId) && b.animeId > 0 ? b.animeId : 0;
    if (!h || !animeId) throw bad('Выбери друга и тайтл');
    const note = b.note === undefined || b.note === '' || b.note === null ? null : cleanBody(b.note, REC_NOTE_MAX);
    if (b.note && !note) throw bad(`Комментарий к совету — до ${REC_NOTE_MAX} символов`);
    const to = await env.DB.prepare(`SELECT p.user_id FROM social_profiles p
      WHERE p.handle = ?2 AND p.enabled = 1 AND p.moderated = 0
        AND EXISTS (SELECT 1 FROM social_follows f WHERE f.follower_id = ?1 AND f.target_id = p.user_id)
        AND EXISTS (SELECT 1 FROM social_follows f WHERE f.follower_id = p.user_id AND f.target_id = ?1)`).bind(u.id, h).first<{ user_id: number }>();
    if (!to) throw new HttpError(403, 'Советовать можно только друзьям — тем, кто подписан на тебя в ответ');
    if (await blockedEither(env, u.id, to.user_id)) throw new HttpError(403, 'Этому пользователю советовать нельзя');
    await limitAction(env, 'rec:' + u.id, 30, 86400, 'Не больше 30 советов в сутки');
    const a = await getAnime(animeId).catch(() => null);
    if (!a) throw notFound('Тайтл не найден');
    const r = await env.DB.prepare(`INSERT OR IGNORE INTO friend_recs (from_id, to_id, anime_id, anime_url, title, poster, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(u.id, to.user_id, a.id, a.url, a.title.slice(0, 200), a.poster ?? null, note, now()).run();
    if (!r.meta.changes) throw new HttpError(409, 'Ты уже советовал(а) этот тайтл этому другу');
    await pushNotice(env, { userId: to.user_id, kind: 'rec', actorId: u.id, animeId: a.id, data: { anime: { url: a.url, title: a.title, poster: a.poster }, ...(note ? { note } : {}) }, dedupe: `rec:${u.id}:${a.id}` });
    return json({ ok: true });
  });

  /** Новые советы мне: от друзей, которые меня не заблокировали; тайтлы, которых ещё нет в моём списке. */
  router.get('/api/recs', async (req, { env }) => {
    const u = await requireUser(req, env);
    const rows = (await env.DB.prepare(`SELECT r.id, r.anime_id, r.anime_url, r.title, r.poster, r.note, r.created_at, p.handle, p.display_name, p.avatar, p.enabled, p.moderated, p.badge
      FROM friend_recs r JOIN social_profiles p ON p.user_id = r.from_id
      WHERE r.to_id = ?1 AND r.state = 'new' AND p.enabled = 1 AND p.moderated = 0
        AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.user_id = ?1 AND e.anime_id = r.anime_id)
        AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.blocker_id = ?1 AND b.target_id = r.from_id) OR (b.blocker_id = r.from_id AND b.target_id = ?1))
      ORDER BY r.created_at DESC LIMIT 30`).bind(u.id).all<any>()).results;
    return json({ items: rows.map((r) => ({ id: r.id, from: toAuthor(r), anime: { id: r.anime_id, url: r.anime_url, title: r.title, poster: r.poster }, note: r.note, at: r.created_at })) });
  });

  router.post('/api/recs/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const rid = validId(id), b = await body<{ action?: unknown }>(req);
    if (!rid || (b.action !== 'plan' && b.action !== 'dismiss')) throw bad('Некорректное действие');
    const r = await env.DB.prepare("SELECT anime_id FROM friend_recs WHERE id = ? AND to_id = ?").bind(rid, u.id).first<{ anime_id: number }>();
    if (!r) throw notFound('Совет не найден');
    if (b.action === 'plan') {
      const a = await getAnime(r.anime_id).catch(() => null);
      if (!a) throw notFound('Тайтл не найден');
      const has = await env.DB.prepare('SELECT 1 FROM entries WHERE user_id = ? AND anime_id = ?').bind(u.id, a.id).first();
      if (!has) await upsertEntry(env, u.id, a, { status: 'planned', notify: true });
    }
    await env.DB.prepare('UPDATE friend_recs SET state = ? WHERE id = ?').bind(b.action === 'plan' ? 'planned' : 'dismissed', rid).run();
    return json({ ok: true });
  });

  // ---------- Персонажи тайтла (для тир-листов) ----------
  router.get('/api/anime/:id/characters', async (req, { env, exec }, { id }) => {
    const u = await requireUser(req, env);
    const animeId = validId(id);
    if (!animeId) throw bad('Некорректный тайтл');
    await limitAction(env, 'chars:' + u.id, 120, 3600, 'Слишком часто — подожди немного');
    return json({ items: await animeCharacters(exec, animeId) });
  });
}

/** Персонажи тайтла с Shikimori (кэш на сутки). Используют тир-листы, любимый персонаж и персонаж недели. */
export async function animeCharacters(exec: { waitUntil(p: Promise<unknown>): void }, animeId: number) {
  {
    const a = await getAnime(animeId).catch(() => null);
    if (!a) throw notFound('Тайтл не найден');
    const sid = Number(a.shikimoriId || a.malId || 0);
    if (!sid) return [];
    const cache = (globalThis as any).caches?.default as Cache | undefined;
    const ck = new Request('https://chars-cache.nya/' + sid);
    let raw: unknown = null;
    const hit = await cache?.match(ck).catch(() => undefined);
    if (hit) raw = await hit.json().catch(() => null);
    else {
      const res = await fetch(`${SHIKI}/api/animes/${sid}/roles`, { headers: { 'user-agent': 'Nya Anime', accept: 'application/json' } }).catch(() => null);
      if (!res || !res.ok) throw new HttpError(502, 'Список персонажей сейчас недоступен, попробуй позже');
      raw = await res.json().catch(() => null);
      if (cache) exec.waitUntil(cache.put(ck, new Response(JSON.stringify(raw), { headers: { 'cache-control': 'public, max-age=86400' } })).catch(() => undefined));
    }
    return parseRoles(raw, a.url);
  }
}
