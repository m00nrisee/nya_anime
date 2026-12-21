// Импорт списков с Shikimori и MyAnimeList по нику, экспорт в разные форматы,
// очистка списков, удаление истории и журнал изменений с восстановлением.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import type { Status } from '../../shared/types';
import type { RemoteItem, JournalItem, YummyActivitySummary } from '../../shared/importing';
import { requireUser } from './auth';
import { limitAction } from './auth-limit';
import { getEntry, logEntryChange, logRemoval, type EntryRow } from './entries';
import { bad, body, HttpError, json, notFound, now, type Router } from './http';
import { getAnime, isBanned, yani } from './yani';

const STATUSES: Status[] = ['watching', 'planned', 'completed', 'paused', 'dropped'];

/** Shikimori: planned, watching, rewatching, completed, on_hold, dropped. */
export function shikiStatus(s: unknown): Status | null {
  return s === 'planned' ? 'planned' : s === 'watching' || s === 'rewatching' ? 'watching' : s === 'completed' ? 'completed' : s === 'on_hold' ? 'paused' : s === 'dropped' ? 'dropped' : null;
}
/** MyAnimeList: watching, completed, on_hold, dropped, plan_to_watch. */
export function malStatus(s: unknown): Status | null {
  return s === 'plan_to_watch' ? 'planned' : s === 'watching' ? 'watching' : s === 'completed' ? 'completed' : s === 'on_hold' ? 'paused' : s === 'dropped' ? 'dropped' : null;
}
const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 300) : '');

/** Ответ Shikimori /api/users/:nick/anime_rates → общий формат. */
export function parseShikimori(raw: unknown): RemoteItem[] {
  if (!Array.isArray(raw)) return [];
  const out: RemoteItem[] = [];
  for (const r of raw) {
    const status = shikiStatus(r?.status), id = int(r?.anime?.id, 1e9);
    if (!status || !id) continue;
    out.push({ externalId: id, title: text(r.anime?.name), titleRu: text(r.anime?.russian) || null, status, episode: int(r.episodes, 100000), score: int(r.score, 10) || null, total: int(r.anime?.episodes, 100000) || null });
  }
  return out;
}

/** Ответ MAL API v2 /users/:user/animelist → общий формат. */
export function parseMal(raw: unknown): RemoteItem[] {
  const data = (raw as any)?.data;
  if (!Array.isArray(data)) return [];
  const out: RemoteItem[] = [];
  for (const r of data) {
    const ls = r?.list_status, id = int(r?.node?.id, 1e9), status = malStatus(ls?.status);
    if (!status || !id) continue;
    out.push({ externalId: id, title: text(r.node?.title), titleRu: null, status, episode: int(ls?.num_episodes_watched, 100000), score: int(ls?.score, 10) || null, total: int(r.node?.num_episodes, 100000) || null });
  }
  return out;
}

/** AniList: CURRENT, REPEATING, PLANNING, COMPLETED, PAUSED, DROPPED. */
export function anilistStatus(s: unknown): Status | null {
  return s === 'CURRENT' || s === 'REPEATING' ? 'watching' : s === 'PLANNING' ? 'planned' : s === 'COMPLETED' ? 'completed' : s === 'PAUSED' ? 'paused' : s === 'DROPPED' ? 'dropped' : null;
}

/** Ответ AniList MediaListCollection → общий формат. Сопоставляем по MAL ID: без него запись пропускается. */
export function parseAniList(raw: unknown): RemoteItem[] {
  const lists = (raw as any)?.data?.MediaListCollection?.lists;
  if (!Array.isArray(lists)) return [];
  const out: RemoteItem[] = [], seen = new Set<number>();
  for (const l of lists) for (const r of Array.isArray(l?.entries) ? l.entries : []) {
    const status = anilistStatus(r?.status), id = int(r?.media?.idMal, 1e9);
    if (!status || !id || seen.has(id)) continue;
    seen.add(id);
    const t = r.media?.title ?? {};
    out.push({ externalId: id, title: text(t.romaji) || text(t.english), titleRu: null, status, episode: int(r.progress, 100000), score: Math.round(typeof r.score === 'number' ? r.score : 0) ? Math.max(1, Math.min(10, Math.round(r.score))) : null, total: int(r.media?.episodes, 100000) || null });
  }
  return out;
}

export const ANILIST_QUERY = 'query($name:String){MediaListCollection(userName:$name,type:ANIME){lists{entries{status progress score(format:POINT_10) media{idMal episodes title{romaji english}}}}}}';

async function fetchAniList(nick: string) {
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'NyaAnime (+https://nyani.uk)' },
    body: JSON.stringify({ query: ANILIST_QUERY, variables: { name: nick } }),
  });
  if (res.status === 404) throw new HttpError(404, 'Пользователь не найден или список скрыт');
  if (res.status === 429) throw new HttpError(429, 'AniList просит подождать — попробуй через минуту');
  const j: any = await res.json().catch(() => null);
  if (!res.ok || j?.errors?.length) {
    const nf = Array.isArray(j?.errors) && j.errors.some((e: any) => e?.status === 404 || /not found/i.test(String(e?.message)));
    if (nf) throw new HttpError(404, 'Пользователь не найден или список скрыт');
    if (j?.errors?.some((e: any) => /private/i.test(String(e?.message)))) throw new HttpError(400, 'Список закрыт настройками приватности на AniList');
    throw new HttpError(502, 'AniList не ответил, попробуй позже');
  }
  return j;
}

const NICK = /^[\p{L}\p{N}_ .\-]{2,40}$/u;

async function fetchJson(url: string, headers: Record<string, string>) {
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'NyaAnime (+https://nyani.uk)', ...headers } });
  if (res.status === 404) throw new HttpError(404, 'Пользователь не найден или список скрыт');
  if (res.status === 403 || res.status === 401) throw new HttpError(400, 'Список закрыт настройками приватности на сайте-источнике');
  if (res.status === 429) throw new HttpError(429, 'Сайт-источник просит подождать — попробуй через минуту');
  if (!res.ok) throw new HttpError(502, 'Сайт-источник не ответил, попробуй позже');
  return res.json();
}

/** Ищет тайтл каталога с тем же MAL ID по названиям (русское, затем оригинальное). */
export async function matchOne(externalId: number, titles: string[]) {
  for (const t of titles.filter(Boolean).slice(0, 3)) {
    const list = await yani<any[]>(`/search?q=${encodeURIComponent(t.slice(0, 80))}&limit=8`, 3600).catch(() => []);
    const hit = (list || []).find((a) => Number(a?.remote_ids?.myanimelist_id) === externalId || Number(a?.remote_ids?.shikimori_id) === externalId);
    if (hit && !isBanned(hit)) {
      const poster = hit.poster?.big || hit.poster?.medium || hit.poster?.small || null;
      return { id: Number(hit.anime_id), url: String(hit.anime_url), title: String(hit.title), poster: poster ? (String(poster).startsWith('//') ? 'https:' + poster : poster) : null, year: hit.year ?? null };
    }
  }
  return null;
}

const csv = (v: unknown) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const xml = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MAL_STATUS: Record<Status, string> = { watching: 'Watching', planned: 'Plan to Watch', completed: 'Completed', paused: 'On-Hold', dropped: 'Dropped' };
const RU_STATUS: Record<Status, string> = { watching: 'Смотрю', planned: 'В планах', completed: 'Просмотрено', paused: 'На паузе', dropped: 'Брошено' };

/** Записать в трекер одну запись из внешнего списка. История просмотров не выдумывается: меняются только списки. */
export async function writeImported(env: Env, userId: number, a: Awaited<ReturnType<typeof getAnime>>, prev: EntryRow | null, status: Status, rawEpisode: unknown, rawScore: unknown, t: number, favorite = false) {
  const total = a.episodes?.count || null;
  // «Просмотрено» без числа серий (так отдаёт Yummy) — значит, досмотрены все
  const episode = status === 'completed' && !int(rawEpisode, 100000) && total ? total : Math.min(int(rawEpisode, 100000), total || 100000);
  const score = rawScore ? Math.max(1, Math.min(10, int(rawScore, 10))) : null;
  await env.DB.prepare(`INSERT INTO entries (user_id, anime_id, status, episode, score, notify, title, url, poster, episodes_total, episodes_aired, duration_min, genres, kind, year, completed_at, updated_at, mal_id, favorite_at)
    VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)
    ON CONFLICT(user_id, anime_id) DO UPDATE SET status = ?3, episode = ?4, score = COALESCE(?5, entries.score), updated_at = ?16, completed_at = COALESCE(entries.completed_at, ?15), mal_id = COALESCE(?17, entries.mal_id), favorite_at = COALESCE(entries.favorite_at, ?18)`)
    .bind(userId, a.id, status, episode, score, a.title, a.url, a.poster, total, a.episodes?.aired ?? null, a.durationMin ?? null, JSON.stringify(a.genres || []), a.kind, a.year, status === 'completed' ? t : null, t, a.malId ?? null, favorite ? t : null).run();
  // Был только в избранном — переносим отметку в запись
  const loose = prev ? null : await env.DB.prepare('SELECT created_at FROM fav_only WHERE user_id = ? AND anime_id = ?').bind(userId, a.id).first<{ created_at: number }>();
  if (loose) await env.DB.batch([
    env.DB.prepare('UPDATE entries SET favorite_at = COALESCE(favorite_at, ?) WHERE user_id = ? AND anime_id = ?').bind(loose.created_at, userId, a.id),
    env.DB.prepare('DELETE FROM fav_only WHERE user_id = ? AND anime_id = ?').bind(userId, a.id),
  ]);
  await logEntryChange(env, userId, a, prev, { status, episode, score: score ?? prev?.score ?? null, favorite: !!prev?.favorite_at || !!loose || favorite }, t, 'import');
}

/** Yummy Anime: списки watch_now, will, watched, lost, postpone. */
export function yummyStatus(s: unknown): Status | null {
  return s === 'watch_now' ? 'watching' : s === 'will' ? 'planned' : s === 'watched' ? 'completed' : s === 'lost' ? 'dropped' : s === 'postpone' ? 'paused' : null;
}

/** Ответ Yummy /users/:id/lists → общий формат. Серий в списках Yummy нет; id тайтла — тот же, что в каталоге Nya. */
export function parseYummyLists(raw: unknown): RemoteItem[] {
  if (!Array.isArray(raw)) return [];
  const out: RemoteItem[] = [], seen = new Set<number>();
  for (const r of raw) {
    const animeId = int(r?.anime_id, 1e9), status = yummyStatus(r?.user?.list?.list?.href);
    if (!animeId || !status || seen.has(animeId)) continue;
    seen.add(animeId);
    const ext = int(r?.remote_ids?.myanimelist_id, 1e9) || int(r?.remote_ids?.shikimori_id, 1e9);
    const score = int(r?.user?.rating, 10);
    out.push({ externalId: ext || animeId, animeId, title: text(r?.title), titleRu: text(r?.title) || null, status, episode: 0, score: score || null, total: null, ...(r?.user?.list?.is_fav === true ? { favorite: true } : {}) });
  }
  return out;
}

/** Активность профиля Yummy (watches.history): дни с сериями или временем → { 'YYYY-MM-DD': { n, sec } }. */
export function parseYummyHistory(raw: unknown): Map<string, { n: number; sec: number }> {
  const out = new Map<string, { n: number; sec: number }>();
  if (!Array.isArray(raw)) return out;
  for (const r of raw.slice(0, 400)) {
    const when = int(r?.when, 4e9), n = int(r?.ep_count, 1000), sec = int(r?.duration, 86400);
    if (!when || (!n && !sec)) continue;
    // Yummy отдаёт полночь дня по UTC — берём саму дату
    out.set(new Date(when * 1000).toISOString().slice(0, 10), { n, sec });
  }
  return out;
}

/** Ник или адрес профиля Yummy (…/users/id123 или …/users/nick) → ник для API. */
export function yummyNick(v: string) {
  const m = /\/users\/([^/?#\s]+)/.exec(v);
  return (m ? decodeURIComponent(m[1]) : v).trim().replace(/^@/, '');
}

async function yummyUser(nick: string): Promise<{ id: number; nickname: string; history: unknown }> {
  let u: any;
  try { u = await yani(`/users/${encodeURIComponent(nick)}`, 0); } catch (e) {
    if (/ 404 /.test(String((e as Error)?.message))) throw new HttpError(404, 'Пользователь Yummy Anime не найден');
    throw new HttpError(502, 'Yummy Anime не ответил, попробуй позже');
  }
  const id = int(u?.id, 1e10);
  if (!id) throw new HttpError(404, 'Пользователь Yummy Anime не найден');
  return { id, nickname: text(u?.nickname).slice(0, 40), history: u?.watches?.history };
}

const summary = (m: Map<string, { n: number; sec: number }>): YummyActivitySummary => {
  let episodes = 0, sec = 0;
  for (const d of m.values()) { episodes += d.n; sec += d.sec; }
  return { days: m.size, episodes, minutes: Math.round(sec / 60) };
};

export function registerImportRoutes(router: Router<Ctx>) {
  // ---------- Импорт по нику ----------
  router.get('/api/import/remote', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const source = url.searchParams.get('source');
    const raw = (url.searchParams.get('user') ?? '').trim();
    const nick = source === 'yummy' ? yummyNick(raw) : raw;
    if (!NICK.test(nick)) throw bad('Укажи ник пользователя');
    await limitAction(env, 'import:remote:' + u.id, 15, 3600, 'Слишком много загрузок списков, попробуй через час');
    let items: RemoteItem[] = [];
    if (source === 'yummy') {
      const y = await yummyUser(nick);
      let lists: unknown;
      try { lists = await yani(`/users/${y.id}/lists`, 0); } catch { throw new HttpError(502, 'Yummy Anime не отдал списки, попробуй позже'); }
      items = parseYummyLists(lists);
      const activity = summary(parseYummyHistory(y.history));
      if (!items.length && !activity.days) throw bad('Списки пусты или скрыты, активности за полгода нет');
      return json({ items, total: items.length, yummy: { nickname: y.nickname, activity } });
    } else if (source === 'shikimori') {
      items = parseShikimori(await fetchJson(`https://shikimori.one/api/users/${encodeURIComponent(nick)}/anime_rates?limit=5000&censored=true`, {}));
    } else if (source === 'mal') {
      if (!env.MAL_CLIENT_ID) throw new HttpError(400, 'Импорт с MyAnimeList по нику ещё не настроен на сервере. Пока можно загрузить файл экспорта MAL (.xml).');
      let next: string | null = `https://api.myanimelist.net/v2/users/${encodeURIComponent(nick)}/animelist?fields=list_status,num_episodes&limit=1000&nsfw=false`;
      for (let page = 0; next && page < 10; page++) {
        const j: any = await fetchJson(next, { 'x-mal-client-id': env.MAL_CLIENT_ID });
        items.push(...parseMal(j));
        next = typeof j?.paging?.next === 'string' && j.paging.next.startsWith('https://api.myanimelist.net/') ? j.paging.next : null;
      }
    } else if (source === 'anilist') {
      items = parseAniList(await fetchAniList(nick));
    } else throw bad('Источник: yummy, shikimori, mal или anilist');
    if (!items.length) throw bad('Список пуст или скрыт');
    return json({ items, total: items.length });
  });

  // ---------- Активность из Yummy Anime ----------
  /** Перенести активность за последние 180 дней. Повторный перенос заменяет прежний. */
  router.post('/api/import/yummy-activity', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ user?: unknown }>(req, 4 * 1024);
    const nick = yummyNick(text(b.user));
    if (!NICK.test(nick)) throw bad('Укажи ник на Yummy Anime');
    await limitAction(env, 'import:yummy-activity:' + u.id, 10, 3600, 'Слишком много переносов активности, попробуй через час');
    const days = parseYummyHistory((await yummyUser(nick)).history);
    const t = now();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM yummy_activity WHERE user_id = ?').bind(u.id),
      ...[...days].map(([day, d]) => env.DB.prepare('INSERT INTO yummy_activity (user_id, day, n, sec, imported_at) VALUES (?, ?, ?, ?, ?)').bind(u.id, day, d.n, d.sec, t)),
    ]);
    return json({ activity: summary(days) });
  });

  router.get('/api/import/yummy-activity', async (req, { env }) => {
    const u = await requireUser(req, env);
    const r = await env.DB.prepare('SELECT COUNT(*) AS days, COALESCE(SUM(n), 0) AS episodes, COALESCE(SUM(sec), 0) AS sec, MAX(imported_at) AS at FROM yummy_activity WHERE user_id = ?').bind(u.id).first<{ days: number; episodes: number; sec: number; at: number | null }>();
    return json({ activity: { days: r?.days ?? 0, episodes: r?.episodes ?? 0, minutes: Math.round((r?.sec ?? 0) / 60) }, importedAt: r?.at ?? null });
  });

  router.del('/api/import/yummy-activity', async (req, { env }) => {
    const u = await requireUser(req, env);
    const r = await env.DB.prepare('DELETE FROM yummy_activity WHERE user_id = ?').bind(u.id).run();
    return json({ removed: r.meta?.changes ?? 0 });
  });

  /** Сопоставить до 12 записей с каталогом по MAL ID. */
  router.post('/api/import/match', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ items?: unknown }>(req, 64 * 1024);
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 12) throw bad('От 1 до 12 записей за раз');
    await limitAction(env, 'import:match:' + u.id, 600, 3600, 'Слишком много запросов сопоставления, попробуй позже');
    const out = await Promise.all(b.items.map(async (raw: any) => {
      const id = int(raw?.externalId, 1e9);
      if (!id) return { externalId: 0, anime: null };
      const titles = [text(raw?.titleRu), text(raw?.title)].filter(Boolean);
      return { externalId: id, anime: await matchOne(id, titles) };
    }));
    return json({ items: out });
  });

  /** Добавить сопоставленные записи. mode=skip не трогает то, что уже в трекере. */
  router.post('/api/import/apply', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ mode?: unknown; entries?: unknown }>(req, 64 * 1024);
    const overwrite = b.mode === 'overwrite';
    if (!Array.isArray(b.entries) || !b.entries.length || b.entries.length > 25) throw bad('От 1 до 25 записей за раз');
    const t = now();
    const results: { animeId: number; state: 'imported' | 'updated' | 'exists' | 'error' }[] = [];
    for (const raw of b.entries as any[]) {
      const animeId = int(raw?.animeId, 1e9), status = STATUSES.includes(raw?.status) ? (raw.status as Status) : null;
      if (!animeId || !status) { results.push({ animeId, state: 'error' }); continue; }
      const prev = await getEntry(env, u.id, animeId);
      if (prev && !overwrite) { results.push({ animeId, state: 'exists' }); continue; }
      const a = await getAnime(animeId).catch(() => null);
      if (!a) { results.push({ animeId, state: 'error' }); continue; }
      await writeImported(env, u.id, a, prev, status, raw.episode, raw.score, t, raw.favorite === true);
      results.push({ animeId, state: prev ? 'updated' : 'imported' });
    }
    return json({ results });
  });

  // ---------- Экспорт ----------
  router.get('/api/me/export/list', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const format = url.searchParams.get('format');
    await limitAction(env, 'export:' + u.id, 30, 3600, 'Слишком много выгрузок, попробуй позже');
    const rows = (await env.DB.prepare('SELECT * FROM entries WHERE user_id = ? ORDER BY status, title').bind(u.id).all<EntryRow>()).results;
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'csv') {
      const lines = [['Название', 'Статус', 'Серий просмотрено', 'Всего серий', 'Оценка', 'Избранное', 'Год', 'Тип', 'MAL ID', 'Ссылка'].join(',')];
      for (const r of rows) lines.push([r.title, RU_STATUS[r.status], r.episode, r.episodes_total, r.score, r.favorite_at ? 'да' : '', r.year, r.kind, r.mal_id, 'https://nyani.uk/anime/' + r.url].map(csv).join(','));
      return new Response('\ufeff' + lines.join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="nya-anime-${stamp}.csv"` } });
    }
    if (format === 'mal') {
      // Формат экспорта MyAnimeList: его принимают MAL и Shikimori. Нужен MAL ID — записи без него пропускаются.
      const withId = rows.filter((r) => r.mal_id);
      const items = withId.map((r) => `  <anime>
    <series_animedb_id>${r.mal_id}</series_animedb_id>
    <series_title><![CDATA[${r.title.replace(/]]>/g, ']]]]><![CDATA[>')}]]></series_title>
    <series_episodes>${r.episodes_total ?? 0}</series_episodes>
    <my_watched_episodes>${r.episode}</my_watched_episodes>
    <my_score>${r.score ?? 0}</my_score>
    <my_status>${xml(MAL_STATUS[r.status])}</my_status>
    <update_on_import>1</update_on_import>
  </anime>`);
      const body = `<?xml version="1.0" encoding="UTF-8" ?>
<myanimelist>
  <myinfo>
    <user_export_type>1</user_export_type>
    <user_total_anime>${withId.length}</user_total_anime>
  </myinfo>
${items.join('\n')}
</myanimelist>
`;
      return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="nya-anime-mal-${stamp}.xml"`, 'x-skipped': String(rows.length - withId.length) } });
    }
    throw bad('Формат: csv или mal');
  });

  /** Дозаполнить MAL ID у старых записей (нужно для выгрузки в формат MAL), по 20 за раз. */
  router.post('/api/me/backfill-ids', async (req, { env }) => {
    const u = await requireUser(req, env);
    const rows = (await env.DB.prepare('SELECT anime_id FROM entries WHERE user_id = ? AND mal_id IS NULL LIMIT 20').bind(u.id).all<{ anime_id: number }>()).results;
    let done = 0;
    for (const r of rows) {
      const a = await getAnime(r.anime_id).catch(() => null);
      await env.DB.prepare('UPDATE entries SET mal_id = ? WHERE user_id = ? AND anime_id = ?').bind(a?.malId ?? 0, u.id, r.anime_id).run();
      if (a?.malId) done++;
    }
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM entries WHERE user_id = ? AND mal_id IS NULL').bind(u.id).first<{ n: number }>();
    return json({ done, left: left?.n ?? 0 });
  });

  // ---------- Очистка списков ----------
  router.del('/api/entries', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const status = url.searchParams.get('status');
    if (url.searchParams.get('confirm') !== 'УДАЛИТЬ') throw bad('Нужно подтверждение');
    if (status !== 'all' && !STATUSES.includes(status as Status)) throw bad('Какой список очистить?');
    const rows = (await env.DB.prepare(`SELECT * FROM entries WHERE user_id = ?${status === 'all' ? '' : ' AND status = ?'}`).bind(...(status === 'all' ? [u.id] : [u.id, status])).all<EntryRow>()).results;
    const t = now();
    // Снимок каждой записи — в журнал, чтобы можно было вернуть
    for (let i = 0; i < rows.length; i += 50) await Promise.all(rows.slice(i, i + 50).map((r) => logRemoval(env, u.id, r, t, 'clear')));
    await env.DB.prepare(`DELETE FROM entries WHERE user_id = ?${status === 'all' ? '' : ' AND status = ?'}`).bind(...(status === 'all' ? [u.id] : [u.id, status])).run();
    return json({ removed: rows.length });
  });

  // ---------- История просмотров: удаление ----------
  router.del('/api/history/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    if (!/^\d{1,15}$/.test(id)) throw bad('Некорректная запись');
    await env.DB.prepare('DELETE FROM watch_log WHERE rowid = ? AND user_id = ?').bind(Number(id), u.id).run();
    return json({ ok: true });
  });
  router.del('/api/history', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const anime = url.searchParams.get('animeId');
    if (anime !== null) {
      if (!/^\d{1,10}$/.test(anime)) throw bad('animeId');
      const r = await env.DB.prepare('DELETE FROM watch_log WHERE user_id = ? AND anime_id = ?').bind(u.id, Number(anime)).run();
      return json({ removed: r.meta.changes });
    }
    if (url.searchParams.get('confirm') !== 'УДАЛИТЬ') throw bad('Нужно подтверждение');
    const r = await env.DB.prepare('DELETE FROM watch_log WHERE user_id = ?').bind(u.id).run();
    return json({ removed: r.meta.changes });
  });

  // ---------- Журнал изменений ----------
  router.get('/api/journal', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    const before = Number(url.searchParams.get('before') ?? 0) || 0;
    const anime = Number(url.searchParams.get('animeId') ?? 0) || 0;
    const rows = (await env.DB.prepare(`SELECT l.*, EXISTS (SELECT 1 FROM entries e WHERE e.user_id = l.user_id AND e.anime_id = l.anime_id) AS present
      FROM entry_log l WHERE l.user_id = ?1 AND (?2 = 0 OR l.id < ?2) AND (?3 = 0 OR l.anime_id = ?3) ORDER BY l.id DESC LIMIT 51`).bind(u.id, before, anime).all<any>()).results;
    const page = rows.slice(0, 50);
    const parse = (v: string | null) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
    const items: JournalItem[] = page.map((r) => {
      const b = parse(r.before), a = parse(r.after);
      const snapshot = r.action === 'remove' || r.action === 'clear';
      return {
        id: r.id, at: r.at, action: r.action, anime: { id: r.anime_id, url: r.url, title: r.title, poster: r.poster },
        before: snapshot ? { status: b?.status, episode: b?.episode, score: b?.score } : b, after: a,
        restorable: snapshot && !r.present,
      };
    });
    return json({ items, nextCursor: rows.length > 50 ? page[page.length - 1].id : null });
  });

  /** Вернуть удалённую запись из журнала (если её ещё нет в трекере). */
  router.post('/api/journal/:id/restore', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    if (!/^\d{1,15}$/.test(id)) throw bad('Некорректная запись');
    const l = await env.DB.prepare("SELECT * FROM entry_log WHERE id = ? AND user_id = ? AND action IN ('remove', 'clear')").bind(Number(id), u.id).first<any>();
    if (!l) throw notFound('Запись журнала не найдена');
    let r: EntryRow;
    try { r = JSON.parse(l.before); } catch { throw bad('Снимок записи повреждён'); }
    if (!r || r.anime_id !== l.anime_id || !STATUSES.includes(r.status)) throw bad('Снимок записи повреждён');
    const res = await env.DB.prepare(`INSERT INTO entries (user_id, anime_id, status, episode, score, drop_reason, notify, title, url, poster, episodes_total, episodes_aired, duration_min, genres, kind, year, started_at, completed_at, updated_at, favorite_at, mal_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, anime_id) DO NOTHING`)
      .bind(u.id, r.anime_id, r.status, int(r.episode, 100000), r.score ?? null, r.drop_reason ?? null, r.notify ? 1 : 0, r.title, r.url, r.poster ?? null, r.episodes_total ?? null, r.episodes_aired ?? null, r.duration_min ?? null, r.genres ?? '[]', r.kind ?? null, r.year ?? null, (r as any).started_at ?? null, r.completed_at ?? null, now(), r.favorite_at ?? null, r.mal_id ?? null).run();
    if (!res.meta.changes) throw bad('Этот тайтл уже есть в трекере');
    await env.DB.prepare('INSERT INTO entry_log (user_id, anime_id, title, url, poster, action, before, after, at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)')
      .bind(u.id, r.anime_id, r.title, r.url, r.poster ?? null, 'restore', JSON.stringify({ status: r.status, episode: r.episode }), now()).run();
    return json({ ok: true });
  });
}

export type { Env };
