// Маршруты BACKEND-002 (история, статистика, филлеры), BACKEND-003 (коллекции), BACKEND-005 (настройки уведомлений).
// Контракт: docs/API_CONTRACTS.md (dev-sync), типы: shared/platform.ts.
import type { Ctx } from '../routes';
import type { HistoryPage, NotificationSettings, NotifyMode, StatsBucket } from '../../shared/platform';
import { currentUser, requireUser, userOffset } from './auth';
import { body, bad, notFound, json, now, type Router } from './http';
import { getEntry, upsertEntry, entryAsAnime } from './entries';
import { getAnime } from './yani';
import {
  HISTORY_MAX, HISTORY_PAGE, PERIOD_LIMIT, advanceThrough, decodeCursor, encodeCursor, parseDay, summarizePeriod, toHistoryItem, validateFillerSkip,
  type HistoryRow, type PeriodRow,
} from './history';
import { addItem, cleanName, cleanNote, createCollection, listCollections, loadCollection, ownCollection, removeItem, renameCollection, reorder } from './collections';

const DAY = 86400;
const posId = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 && /^\d+$/.test(String(v)) ? n : null; };
const BUCKETS = new Set<StatsBucket>(['day', 'week', 'month']);

export function registerPlatformRoutes(router: Router<Ctx>) {
  // ---------- BACKEND-002: история ----------
  router.get('/api/history', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const off = userOffset(u);
    const q = url.searchParams;
    const limitRaw = q.get('limit');
    const limit = limitRaw === null ? HISTORY_PAGE : Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 1 || limit > HISTORY_MAX) throw bad(`limit: от 1 до ${HISTORY_MAX}`);
    const order = q.get('order') ?? 'desc';
    if (order !== 'desc' && order !== 'asc') throw bad('order: desc или asc');
    const cursor = decodeCursor(q.get('cursor'));
    if (cursor === undefined) throw bad('Некорректный курсор');
    const where = ['w.user_id = ?'];
    const args: (number | string)[] = [u.id];
    for (const [key, edge] of [['from', 0], ['to', 1]] as const) {
      const raw = q.get(key);
      if (raw === null) continue;
      const t = parseDay(raw, off);
      if (t === null) throw bad(`${key}: дата YYYY-MM-DD`);
      where.push(edge ? 'w.at < ?' : 'w.at >= ?');
      args.push(edge ? t + DAY : t);
    }
    const anime = q.get('animeId');
    if (anime !== null) {
      const id = posId(anime);
      if (!id) throw bad('animeId');
      where.push('w.anime_id = ?');
      args.push(id);
    }
    if (cursor) {
      where.push(order === 'desc' ? '(w.at < ? OR (w.at = ? AND w.rowid < ?))' : '(w.at > ? OR (w.at = ? AND w.rowid > ?))');
      args.push(cursor.at, cursor.at, cursor.id);
    }
    const dir = order === 'desc' ? 'DESC' : 'ASC';
    const rows = (await env.DB.prepare(
      `SELECT w.rowid AS id, w.anime_id, w.episode, w.minutes, w.at, w.filler_skipped, e.title, e.url, e.poster
       FROM watch_log w LEFT JOIN entries e ON e.user_id = w.user_id AND e.anime_id = w.anime_id
       WHERE ${where.join(' AND ')} ORDER BY w.at ${dir}, w.rowid ${dir} LIMIT ?`,
    ).bind(...args, limit + 1).all<HistoryRow>()).results;
    const page = rows.slice(0, limit);
    // Тайтл убрали из трекера, а история осталась: подтягиваем название из каталога (кэш 6 ч), не больше 12 тайтлов за запрос
    const missing = [...new Set(page.filter((r) => !r.url).map((r) => r.anime_id))].slice(0, 12);
    if (missing.length) {
      const found = new Map((await Promise.all(missing.map((id) => getAnime(id).catch(() => null)))).filter((a): a is NonNullable<typeof a> => !!a).map((a) => [a.id, a]));
      for (const r of page) {
        const a = !r.url ? found.get(r.anime_id) : undefined;
        if (a) { r.title = a.title; r.url = a.url; r.poster = a.poster; }
      }
    }
    const last = page[page.length - 1];
    const res: HistoryPage = { items: page.map((r) => toHistoryItem(r, off)), nextCursor: rows.length > limit && last ? encodeCursor(last.at, last.id) : null };
    return json(res);
  });

  router.get('/api/stats/period', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const q = url.searchParams;
    const off = userOffset(u);
    const from = q.get('from') ?? '', to = q.get('to') ?? '';
    const start = parseDay(from, off), endDay = parseDay(to, off);
    if (start === null || endDay === null) throw bad('from и to: даты YYYY-MM-DD');
    if (from > to) throw bad('from позже to');
    const bucket = (q.get('bucket') ?? 'day') as StatsBucket;
    if (!BUCKETS.has(bucket)) throw bad('bucket: day, week или month');
    if ((endDay - start) / DAY + 1 > PERIOD_LIMIT[bucket]) throw bad(`Слишком длинный период для bucket=${bucket}`);
    const end = endDay + DAY;
    const [since, rows, completed, genres] = await Promise.all([
      env.DB.prepare('SELECT MIN(at) AS t FROM watch_log WHERE user_id = ?').bind(u.id).first<{ t: number | null }>(),
      // Первый зачёт каждой серии; если серию хоть раз смотрели, а не пропускали — она не филлер-пропуск
      env.DB.prepare(
        `SELECT anime_id, episode, MIN(at) AS at, MAX(minutes) AS minutes, MIN(filler_skipped) AS filler
         FROM watch_log WHERE user_id = ? GROUP BY anime_id, episode HAVING MIN(at) >= ? AND MIN(at) < ?`,
      ).bind(u.id, start, end).all<PeriodRow>(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM entries WHERE user_id = ? AND status = 'completed' AND completed_at >= ? AND completed_at < ?").bind(u.id, start, end).first<{ n: number }>(),
      env.DB.prepare('SELECT anime_id, genres FROM entries WHERE user_id = ?').bind(u.id).all<{ anime_id: number; genres: string | null }>(),
    ]);
    return json(summarizePeriod({
      from, to, bucket, since: since?.t ?? null, rows: rows.results, completed: completed?.n ?? 0,
      genres: new Map(genres.results.map((g) => [g.anime_id, g.genres])), offset: off,
    }));
  });

  router.post('/api/entries/:id/skip-fillers', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const animeId = posId(id);
    const b = await body<{ episodes?: unknown }>(req);
    const entry = animeId ? await getEntry(env, u.id, animeId) : null;
    if (!entry || !animeId) throw notFound('Тайтла нет в трекере');
    const g = await env.DB.prepare('SELECT data FROM guides WHERE anime_id = ?').bind(animeId).first<{ data: string }>();
    let fillers: { ep: number; kind: string }[] = [];
    try { const parsed = g ? JSON.parse(g.data)?.fillers : null; if (Array.isArray(parsed)) fillers = parsed.filter((f: any) => f && Number.isInteger(f.ep) && typeof f.kind === 'string'); } catch { /* нет гайда */ }
    if (!fillers.length) throw bad('Для этого тайтла нет списка филлеров');
    const logged = new Set((await env.DB.prepare('SELECT DISTINCT episode FROM watch_log WHERE user_id = ? AND anime_id = ?').bind(u.id, animeId).all<{ episode: number }>()).results.map((r) => r.episode));
    const v = validateFillerSkip(b.episodes, fillers, logged, entry.episodes_total);
    if ('error' in v) throw bad(v.error);
    const t = now();
    const mins = entry.duration_min && entry.duration_min > 0 ? entry.duration_min : 0; // неизвестную длительность не подставляем
    if (v.episodes.length) await env.DB.batch(v.episodes.map((ep) => env.DB.prepare(
      'INSERT INTO watch_log (user_id, anime_id, episode, minutes, at, filler_skipped) SELECT ?1, ?2, ?3, ?4, ?5, 1 WHERE NOT EXISTS (SELECT 1 FROM watch_log WHERE user_id = ?1 AND anime_id = ?2 AND episode = ?3)',
    ).bind(u.id, animeId, ep, mins, t)));
    const fillerSet = new Set(fillers.filter((f) => f.kind === 'filler').map((f) => f.ep));
    const passable = new Set([...v.episodes, ...[...logged].filter((e) => fillerSet.has(e))]);
    const target = advanceThrough(entry.episode, passable);
    let episode = entry.episode;
    if (target > entry.episode) episode = (await upsertEntry(env, u.id, entryAsAnime(entry) as any, { episode: target })).episode;
    return json({ skipped: v.episodes, episode });
  });

  // ---------- BACKEND-003: коллекции ----------
  router.get('/api/collections', async (req, { env }) => {
    const u = await requireUser(req, env);
    return json({ items: await listCollections(env, u.id) });
  });

  router.post('/api/collections', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ name?: unknown; note?: unknown }>(req);
    const id = await createCollection(env, u.id, cleanName(b.name), cleanNote(b.note));
    return json({ collection: await loadCollection(env, await ownCollection(env, u.id, id)) }, { status: 201 });
  });

  router.get('/api/collections/by-anime/:animeId', async (req, { env }, { animeId }) => {
    const u = await requireUser(req, env);
    const a = posId(animeId);
    if (!a) throw bad('animeId');
    const rows = (await env.DB.prepare('SELECT c.id FROM collections c JOIN collection_items i ON i.collection_id = c.id WHERE c.user_id = ? AND i.anime_id = ? ORDER BY c.id').bind(u.id, a).all<{ id: number }>()).results;
    return json({ ids: rows.map((r) => r.id) });
  });

  router.get('/api/collections/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    return json({ collection: await loadCollection(env, await ownCollection(env, u.id, id)) });
  });

  router.put('/api/collections/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const row = await ownCollection(env, u.id, id);
    const b = await body<{ name?: unknown; note?: unknown; isPublic?: unknown }>(req);
    if (b.isPublic !== undefined) {
      if (typeof b.isPublic !== 'boolean') throw bad('isPublic');
      await env.DB.prepare('UPDATE collections SET is_public = ?, updated_at = ? WHERE id = ? AND user_id = ?').bind(b.isPublic ? 1 : 0, now(), row.id, u.id).run();
    }
    if (b.name !== undefined || b.note !== undefined) await renameCollection(env, row, u.id, b.name === undefined ? undefined : cleanName(b.name), b.note === undefined ? undefined : cleanNote(b.note));
    return json({ collection: await loadCollection(env, await ownCollection(env, u.id, id)) });
  });

  /** Открытые коллекции профиля (владелец видит и закрытые). */
  router.get('/api/social/profiles/:handle/collections', async (req, { env }, { handle }) => {
    const p = await env.DB.prepare('SELECT user_id FROM social_profiles WHERE handle = ? AND enabled = 1 AND moderated = 0').bind(String(handle).toLowerCase()).first<{ user_id: number }>();
    if (!p) throw notFound('Профиль не найден');
    const u = await currentUser(req, env);
    return json({ items: await listCollections(env, p.user_id, u?.id !== p.user_id) });
  });

  /** Просмотр чужой открытой коллекции. */
  router.get('/api/collections/:id/view', async (req, { env }, { id }) => {
    const n = posId(id);
    if (!n) throw notFound('Коллекция не найдена');
    const u = await currentUser(req, env);
    const row = await env.DB.prepare(`SELECT c.id, c.name, c.note, c.created_at, c.updated_at, c.is_public, c.user_id, p.handle, p.display_name, p.avatar
      FROM collections c JOIN social_profiles p ON p.user_id = c.user_id WHERE c.id = ? AND p.enabled = 1 AND p.moderated = 0`).bind(n).first<any>();
    if (!row || (!row.is_public && row.user_id !== u?.id)) throw notFound('Коллекция не найдена или закрыта');
    const c = await loadCollection(env, row);
    return json({ collection: { ...c, owner: { handle: row.handle, displayName: row.display_name, avatar: row.avatar ?? null } } });
  });

  router.del('/api/collections/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const row = await ownCollection(env, u.id, id);
    await env.DB.prepare('DELETE FROM collections WHERE id = ? AND user_id = ?').bind(row.id, u.id).run();
    return json({ ok: true });
  });

  router.post('/api/collections/:id/items', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const row = await ownCollection(env, u.id, id);
    const b = await body<{ animeId?: unknown }>(req);
    const animeId = typeof b.animeId === 'number' && Number.isSafeInteger(b.animeId) && b.animeId > 0 ? b.animeId : null;
    if (!animeId) throw bad('animeId');
    // Карточку берём из трекера, иначе из каталога; трекер не меняется
    const e = await getEntry(env, u.id, animeId);
    const card = e ? { id: animeId, title: e.title, url: e.url, poster: e.poster } : await getAnime(animeId).catch(() => null);
    if (!card) throw notFound('Тайтл не найден');
    await addItem(env, row, { id: animeId, title: card.title, url: card.url, poster: card.poster });
    return json({ collection: await loadCollection(env, await ownCollection(env, u.id, id)) }, { status: 201 });
  });

  router.del('/api/collections/:id/items/:animeId', async (req, { env }, { id, animeId }) => {
    const u = await requireUser(req, env);
    const row = await ownCollection(env, u.id, id);
    const a = posId(animeId);
    if (!a) throw notFound('Тайтла нет в коллекции');
    await removeItem(env, row, a);
    return json({ collection: await loadCollection(env, await ownCollection(env, u.id, id)) });
  });

  router.put('/api/collections/:id/order', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const row = await ownCollection(env, u.id, id);
    const b = await body<{ animeIds?: unknown }>(req);
    await reorder(env, row, b.animeIds);
    return json({ collection: await loadCollection(env, await ownCollection(env, u.id, id)) });
  });

  // ---------- BACKEND-005: настройки уведомлений ----------
  async function settings(env: Ctx['env'], userId: number): Promise<NotificationSettings> {
    const [r, muted, pending] = await Promise.all([
      env.DB.prepare('SELECT tg_chat_id, notify_episodes, notify_reports, notify_mode, notify_hour FROM users WHERE id = ?').bind(userId).first<any>(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM entries WHERE user_id = ? AND notify = 0 AND status IN ('watching','planned','paused')").bind(userId).first<{ n: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM notify_queue WHERE user_id = ? AND state = 'pending'").bind(userId).first<{ n: number }>(),
    ]);
    return {
      telegramLinked: !!r?.tg_chat_id, episodes: !!r?.notify_episodes, reports: !!r?.notify_reports,
      mode: r?.notify_mode === 'daily' ? 'daily' : 'instant', dailyHour: Number.isInteger(r?.notify_hour) ? r.notify_hour : 20,
      mutedTitles: muted?.n ?? 0, pending: pending?.n ?? 0,
    };
  }

  router.get('/api/me/notifications', async (req, { env }) => {
    const u = await requireUser(req, env);
    return json(await settings(env, u.id));
  });

  router.put('/api/me/notifications', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<Record<string, unknown>>(req);
    const sets: string[] = [], args: (number | string)[] = [];
    for (const [key, col] of [['episodes', 'notify_episodes'], ['reports', 'notify_reports']] as const) {
      if (b[key] === undefined) continue;
      if (typeof b[key] !== 'boolean') throw bad(`${key}: true или false`);
      sets.push(`${col} = ?`); args.push(b[key] ? 1 : 0);
    }
    if (b.mode !== undefined) {
      if (b.mode !== 'instant' && b.mode !== 'daily') throw bad('mode: instant или daily');
      sets.push('notify_mode = ?'); args.push(b.mode as NotifyMode);
    }
    if (b.dailyHour !== undefined) {
      if (typeof b.dailyHour !== 'number' || !Number.isInteger(b.dailyHour) || b.dailyHour < 0 || b.dailyHour > 23) throw bad('dailyHour: от 0 до 23');
      sets.push('notify_hour = ?'); args.push(b.dailyHour);
    }
    if (sets.length) await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...args, u.id).run();
    return json(await settings(env, u.id));
  });
}
