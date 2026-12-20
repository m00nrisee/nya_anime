import { openCapsules } from './capsules';
import type { Env } from '../env';
import type { AnimeFull, Entry, Status } from '../../shared/types';
import { now } from './http';

export interface EntryRow {
  anime_id: number;
  status: Status;
  episode: number;
  score: number | null;
  drop_reason: string | null;
  notify: number;
  title: string;
  url: string;
  poster: string | null;
  episodes_total: number | null;
  episodes_aired: number | null;
  duration_min: number | null;
  genres: string | null;
  kind: string | null;
  year: number | null;
  completed_at?: number | null;
  favorite_at?: number | null;
  mal_id?: number | null;
  updated_at: number;
}

export const toEntry = (r: EntryRow): Entry => ({
  animeId: r.anime_id,
  status: r.status,
  episode: r.episode,
  score: r.score,
  dropReason: r.drop_reason,
  notify: !!r.notify,
  title: r.title,
  url: r.url,
  poster: r.poster,
  episodesTotal: r.episodes_total,
  episodesAired: r.episodes_aired,
  durationMin: r.duration_min,
  genres: r.genres ? JSON.parse(r.genres) : [],
  kind: r.kind,
  year: r.year,
  favorite: !!r.favorite_at,
  updatedAt: r.updated_at,
});

export async function getEntry(env: Env, userId: number, animeId: number) {
  return env.DB.prepare('SELECT * FROM entries WHERE user_id = ? AND anime_id = ?').bind(userId, animeId).first<EntryRow>();
}

export async function listEntries(env: Env, userId: number, status?: Status) {
  const q = status
    ? env.DB.prepare('SELECT * FROM entries WHERE user_id = ? AND status = ? ORDER BY updated_at DESC').bind(userId, status)
    : env.DB.prepare('SELECT * FROM entries WHERE user_id = ? ORDER BY updated_at DESC').bind(userId);
  const r = await q.all<EntryRow>();
  return r.results;
}

export interface EntryPatch {
  status?: Status;
  episode?: number;
  score?: number | null;
  dropReason?: string | null;
  notify?: boolean;
  favorite?: boolean;
}

/**
 * Создаёт или меняет запись трекера. Данные тайтла берутся из `a`,
 * чтобы список открывался без запросов к Yummy.
 */
export async function upsertEntry(env: Env, userId: number, a: Pick<AnimeFull, 'id' | 'url' | 'title' | 'poster' | 'episodes' | 'durationMin' | 'genres' | 'kind' | 'year'> & { malId?: number | null }, patch: EntryPatch) {
  const prev = await getEntry(env, userId, a.id);
  const t = now();
  const total = a.episodes?.count || null;
  let status: Status = patch.status ?? prev?.status ?? 'planned';
  let episode = patch.episode ?? prev?.episode ?? 0;
  if (total && episode > total) episode = total;
  if (episode < 0) episode = 0;
  // Досмотрел последнюю серию вышедшего тайтла: отмечаем «Просмотрено»
  if (patch.episode !== undefined && total && episode >= total && a.episodes && a.episodes.aired >= total) status = 'completed';
  if (patch.status === 'completed' && total) episode = Math.max(episode, total);
  if (patch.episode !== undefined && !patch.status && episode > 0 && (status === 'planned' || status === 'paused')) status = 'watching';
  const score = patch.score === undefined ? prev?.score ?? null : patch.score;
  const dropReason = patch.dropReason === undefined ? prev?.drop_reason ?? null : patch.dropReason;
  const notify = patch.notify === undefined ? (prev ? prev.notify : 1) : patch.notify ? 1 : 0;
  // Тайтл был только в избранном — при добавлении в список отметка переезжает в запись
  const loose = prev ? null : await env.DB.prepare('SELECT created_at FROM fav_only WHERE user_id = ? AND anime_id = ?').bind(userId, a.id).first<{ created_at: number }>();
  if (loose) await env.DB.prepare('DELETE FROM fav_only WHERE user_id = ? AND anime_id = ?').bind(userId, a.id).run();
  const favorite = patch.favorite === undefined ? prev?.favorite_at ?? loose?.created_at ?? null : patch.favorite ? prev?.favorite_at ?? loose?.created_at ?? t : null;

  await env.DB.prepare(
    `INSERT INTO entries (user_id, anime_id, status, episode, score, drop_reason, notify, title, url, poster, episodes_total, episodes_aired, duration_min, genres, kind, year, started_at, completed_at, updated_at, favorite_at, mal_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)
     ON CONFLICT(user_id, anime_id) DO UPDATE SET
       status = ?3, episode = ?4, score = ?5, drop_reason = ?6, notify = ?7, title = ?8, url = ?9, poster = ?10,
       episodes_total = ?11, episodes_aired = ?12, duration_min = ?13, genres = ?14, kind = ?15, year = ?16,
       started_at = COALESCE(entries.started_at, ?17), completed_at = ?18, updated_at = ?19, favorite_at = ?20, mal_id = COALESCE(?21, entries.mal_id)`,
  )
    .bind(
      userId, a.id, status, episode, score, dropReason, notify, a.title, a.url, a.poster,
      total, a.episodes?.aired ?? null, a.durationMin ?? null, JSON.stringify(a.genres || []), a.kind, a.year,
      status === 'watching' || episode > 0 ? t : null,
      status === 'completed' ? (prev?.status === 'completed' ? prev.completed_at ?? t : t) : null,
      t, favorite, a.malId ?? null,
    )
    .run();
  await logEntryChange(env, userId, a, prev, { status, episode, score, favorite: !!favorite }, t);
  // Студии и оценка сайта — для аниме-паспорта и «Кто ты как зритель» (есть только у полной карточки тайтла)
  const full = a as { studios?: unknown; rating?: unknown };
  const studios = Array.isArray(full.studios) ? JSON.stringify(full.studios.filter((x) => typeof x === 'string').slice(0, 5)) : null;
  const rating = typeof full.rating === 'number' && full.rating > 0 && full.rating <= 10 ? full.rating : null;
  if (studios || rating !== null) await env.DB.prepare('UPDATE entries SET studios = COALESCE(?, studios), site_rating = COALESCE(?, site_rating) WHERE user_id = ? AND anime_id = ?').bind(studios, rating, userId, a.id).run().catch(() => undefined);
  // Досмотрел — капсулы времени этого тайтла открываются
  if (status === 'completed' && prev?.status !== 'completed') await openCapsules(env, userId, a.id).catch(() => 0);
  // Включена отправка в Shikimori — ставим запись в очередь (только если поменялось то, что знает Shikimori)
  if (!prev || prev.status !== status || prev.episode !== episode || prev.score !== score) {
    await env.DB.prepare(`INSERT INTO shiki_push (user_id, anime_id, at) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM shiki_links WHERE user_id = ?1 AND push = 1)
      ON CONFLICT(user_id, anime_id) DO UPDATE SET at = excluded.at, tries = 0`).bind(userId, a.id, t).run().catch(() => undefined);
  }

  // Каждая новая серия идёт в историю для статистики
  const prevEp = prev?.episode ?? 0;
  if (episode > prevEp) {
    const mins = a.durationMin || 24;
    const stmts = [];
    for (let e = prevEp + 1; e <= episode && e - prevEp <= 500; e++) {
      // Уже зачтённая серия (откат и повторная отметка, пропущенный филлер) второй раз не пишется
      stmts.push(env.DB.prepare('INSERT INTO watch_log (user_id, anime_id, episode, minutes, at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM watch_log WHERE user_id = ?1 AND anime_id = ?2 AND episode = ?3)').bind(userId, a.id, e, mins, t));
    }
    if (stmts.length) await env.DB.batch(stmts);
  }
  return toEntry((await getEntry(env, userId, a.id))!);
}

/** Карточка тайтла из записи трекера: для операций, где не нужен свежий запрос к Yummy. */
export const entryAsAnime = (r: EntryRow) => ({
  id: r.anime_id,
  url: r.url,
  title: r.title,
  poster: r.poster,
  episodes: r.episodes_total || r.episodes_aired ? { count: r.episodes_total || 0, aired: r.episodes_aired || 0, next: null, prev: null } : null,
  durationMin: r.duration_min,
  genres: r.genres ? JSON.parse(r.genres) : [],
  kind: r.kind,
  year: r.year,
});

type LogState = { status: Status; episode: number; score: number | null; favorite: boolean };
const snap = (r: EntryRow): LogState => ({ status: r.status, episode: r.episode, score: r.score, favorite: !!r.favorite_at });

/** Журнал изменений: что поменялось в записи. Частые отметки серий одного тайтла склеиваются в одну строку за 30 минут. */
export async function logEntryChange(env: Env, userId: number, a: { id: number; title: string; url: string; poster: string | null }, prev: EntryRow | null, next: LogState, t: number, forced?: 'import' | 'restore') {
  const before = prev ? snap(prev) : null;
  const changes: [string, unknown, unknown][] = [];
  if (forced) changes.push([forced, before, next]);
  else if (!before) changes.push(['add', null, next]);
  else {
    if (before.status !== next.status) changes.push(['status', before.status, next.status]);
    if (before.score !== next.score) changes.push(['score', before.score, next.score]);
    if (before.favorite !== next.favorite) changes.push(['favorite', before.favorite, next.favorite]);
    if (before.episode !== next.episode && before.status === next.status) changes.push(['episode', before.episode, next.episode]);
  }
  for (const [action, b, n] of changes) {
    if (action === 'episode') {
      const last = await env.DB.prepare("SELECT id, before FROM entry_log WHERE user_id = ? AND anime_id = ? AND action = 'episode' AND at > ? ORDER BY id DESC LIMIT 1").bind(userId, a.id, t - 1800).first<{ id: number; before: string }>();
      if (last) { await env.DB.prepare('UPDATE entry_log SET after = ?, at = ? WHERE id = ?').bind(JSON.stringify(n), t, last.id).run(); continue; }
    }
    await env.DB.prepare('INSERT INTO entry_log (user_id, anime_id, title, url, poster, action, before, after, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(userId, a.id, a.title, a.url, a.poster, action, JSON.stringify(b), JSON.stringify(n), t).run();
  }
}

/** Снимок перед удалением: по нему запись можно вернуть из журнала. */
export async function logRemoval(env: Env, userId: number, r: EntryRow, t: number, action: 'remove' | 'clear' = 'remove') {
  await env.DB.prepare('INSERT INTO entry_log (user_id, anime_id, title, url, poster, action, before, after, at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)')
    .bind(userId, r.anime_id, r.title, r.url, r.poster, action, JSON.stringify(r), t).run();
}
