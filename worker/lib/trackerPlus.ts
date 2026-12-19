// Трекер+ (п. 10–17): темп и прогноз, план «догнать онгоинг», очередь марафона, заброшенные тайтлы,
// подписка на календарь (.ics), оценки серий, автопропуск филлеров.
import type { Ctx } from '../routes';
import type { Env } from '../env';
import { PACE_WINDOW_DAYS, STALE_DAYS, catchUp, forecastAt, pacePerDay } from '../../shared/trackerPlan';
import { currentUser, requireUser, sha256 } from './auth';
import { limitAction } from './auth-limit';
import { bad, body, json, notFound, now, type Router } from './http';
import { entryAsAnime, getEntry, upsertEntry, type EntryRow } from './entries';
import { advanceThrough } from './history';
import { pushNotice } from './notices';
import { schedule } from './yani';

const DAY = 86400;
const QUEUE_MAX = 100;
const posId = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 && /^\d+$/.test(String(v)) ? n : null; };
const epNum = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5000 ? v : null);

/** Ближайшая серия по расписанию: anime_id → время выхода. Ошибка расписания не ломает ответ. */
async function nextAirings(): Promise<Map<number, { at: number; episode: number }>> {
  const m = new Map<number, { at: number; episode: number }>();
  try {
    for (const s of await schedule(false)) if (!m.has(s.id) || s.next < m.get(s.id)!.at) m.set(s.id, { at: s.next, episode: s.episode });
  } catch { /* без расписания — без планов для онгоингов */ }
  return m;
}

/** Темп: серии без пропущенных филлеров за последние две недели. */
async function userPace(env: Env, userId: number, t: number) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM watch_log WHERE user_id = ? AND at > ? AND filler_skipped = 0').bind(userId, t - PACE_WINDOW_DAYS * DAY).first<{ n: number }>();
  const episodes = r?.n ?? 0;
  return { episodes, perDay: pacePerDay(episodes) };
}

const remainingOf = (e: Pick<EntryRow, 'episode' | 'episodes_total' | 'episodes_aired'>) => {
  const total = e.episodes_total || e.episodes_aired || 0;
  return total ? Math.max(0, total - e.episode) : 0;
};

/** Автопропуск филлеров после «+1»: подряд идущие известные филлеры засчитываются как пропущенные. */
export async function skipFillersAfter(env: Env, userId: number, entry: { animeId: number; episode: number; status: string }) {
  if (entry.status === 'completed') return { skipped: [] as number[], entry: null };
  const g = await env.DB.prepare('SELECT data FROM guides WHERE anime_id = ?').bind(entry.animeId).first<{ data: string }>();
  let fillers = new Set<number>();
  try {
    const list = g ? JSON.parse(g.data)?.fillers : null;
    if (Array.isArray(list)) fillers = new Set(list.filter((f: any) => f && f.kind === 'filler' && Number.isInteger(f.ep)).map((f: any) => f.ep as number));
  } catch { /* нет гайда */ }
  const row = await getEntry(env, userId, entry.animeId);
  if (!fillers.size || !row) return { skipped: [], entry: null };
  const limit = row.episodes_total || row.episodes_aired || Infinity;
  let target = advanceThrough(row.episode, fillers);
  if (target >= limit) target = Math.max(row.episode, limit - 1); // последнюю серию тайтла не перепрыгиваем — её отмечают сами
  if (target <= row.episode) return { skipped: [], entry: null };
  const skipped = Array.from({ length: target - row.episode }, (_, i) => row.episode + 1 + i);
  const t = now(), mins = row.duration_min && row.duration_min > 0 ? row.duration_min : 0;
  await env.DB.batch(skipped.map((ep) => env.DB.prepare(
    'INSERT INTO watch_log (user_id, anime_id, episode, minutes, at, filler_skipped) SELECT ?1, ?2, ?3, ?4, ?5, 1 WHERE NOT EXISTS (SELECT 1 FROM watch_log WHERE user_id = ?1 AND anime_id = ?2 AND episode = ?3)',
  ).bind(userId, entry.animeId, ep, mins, t)));
  const next = await upsertEntry(env, userId, entryAsAnime(row) as any, { episode: target });
  return { skipped, entry: next };
}

type QueueRow = Pick<EntryRow, 'anime_id' | 'title' | 'url' | 'poster' | 'status' | 'episode' | 'episodes_total' | 'episodes_aired' | 'duration_min'> & { position: number };

async function loadQueue(env: Env, userId: number) {
  const rows = (await env.DB.prepare(`SELECT q.position, e.anime_id, e.title, e.url, e.poster, e.status, e.episode, e.episodes_total, e.episodes_aired, e.duration_min
    FROM marathon_queue q JOIN entries e ON e.user_id = q.user_id AND e.anime_id = q.anime_id WHERE q.user_id = ? ORDER BY q.position LIMIT ${QUEUE_MAX}`).bind(userId).all<QueueRow>()).results;
  const t = now();
  const { perDay } = await userPace(env, userId, t);
  let acc = 0, minutes = 0;
  const items = rows.map((r) => {
    const left = remainingOf(r);
    const mins = left * (r.duration_min || 24);
    acc += left;
    minutes += mins;
    return { animeId: r.anime_id, title: r.title, url: r.url, poster: r.poster, status: r.status, episode: r.episode, total: r.episodes_total || r.episodes_aired || null, left, minutes: mins, doneAt: forecastAt(acc, perDay, t) };
  });
  return { items, episodes: acc, minutes, pace: perDay, doneAt: forecastAt(acc, perDay, t) };
}

const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
const icsEsc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/[\r\n]+/g, ' ');
const icsTime = (t: number) => new Date(t * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
/** Строки .ics не длиннее 75 байт (RFC 5545): переносим с пробелом в начале. */
function fold(line: string) {
  const out: string[] = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > 73) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

export function buildIcs(events: { id: number; episode: number; at: number; minutes: number; title: string; url: string }[], origin: string, stamp: number) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nya Anime//Calendar//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Nya Anime — мои серии', 'X-PUBLISHED-TTL:PT6H', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}-${e.episode}@nyani.uk`, `DTSTAMP:${icsTime(stamp)}`, `DTSTART:${icsTime(e.at)}`, `DURATION:PT${Math.max(1, Math.min(600, e.minutes))}M`,
      `SUMMARY:${icsEsc(`${e.title} — ${e.episode}-я серия`)}`, `URL:${origin}/anime/${encodeURIComponent(e.url)}`, `DESCRIPTION:${icsEsc(`Новая серия на Nya Anime: ${origin}/anime/${encodeURIComponent(e.url)}`)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function registerTrackerPlus(router: Router<Ctx>) {
  /** Темп, прогнозы по «Смотрю», планы для онгоингов и заброшенные тайтлы. */
  router.get('/api/tracker/plan', async (req, { env }) => {
    const u = await requireUser(req, env);
    const t = now();
    const [pace, rows, hidden, airing] = await Promise.all([
      userPace(env, u.id, t),
      env.DB.prepare("SELECT * FROM entries WHERE user_id = ? AND status IN ('watching', 'paused') ORDER BY updated_at DESC LIMIT 300").bind(u.id).all<EntryRow>(),
      env.DB.prepare("SELECT anime_id FROM dismissed WHERE user_id = ? AND kind = 'stale' AND created_at > ?").bind(u.id, t - 60 * DAY).all<{ anime_id: number }>(),
      nextAirings(),
    ]);
    const hid = new Set(hidden.results.map((r) => r.anime_id));
    const card = (e: EntryRow) => ({ animeId: e.anime_id, title: e.title, url: e.url, poster: e.poster, status: e.status, episode: e.episode, total: e.episodes_total || null, aired: e.episodes_aired || null, updatedAt: e.updated_at });
    const watching = rows.results.filter((e) => e.status === 'watching').map((e) => {
      const next = airing.get(e.anime_id);
      const aired = next ? Math.max(e.episodes_aired || 0, next.episode - 1) : e.episodes_aired || 0;
      const left = remainingOf(e);
      return {
        ...card(e), aired: aired || null, left, nextAt: next?.at ?? null,
        forecastAt: next ? null : forecastAt(left, pace.perDay, t),
        catchUp: catchUp({ episode: e.episode, aired, total: e.episodes_total || 0, nextAt: next?.at ?? null, now: t }),
      };
    });
    const stale = rows.results.filter((e) => e.updated_at < t - STALE_DAYS * DAY && !hid.has(e.anime_id)).sort((a, b) => a.updated_at - b.updated_at).slice(0, 12).map(card);
    return json({ now: t, pace: { episodes: pace.episodes, days: PACE_WINDOW_DAYS, perDay: pace.perDay }, watching, stale });
  });

  // ---------- Очередь марафона ----------
  router.get('/api/queue', async (req, { env }) => json(await loadQueue(env, (await requireUser(req, env)).id)));

  router.post('/api/queue/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const animeId = posId(id);
    const e = animeId ? await getEntry(env, u.id, animeId) : null;
    if (!e || !animeId) throw notFound('Сначала добавь тайтл в трекер');
    if (e.status === 'completed') throw bad('Тайтл уже просмотрен');
    const n = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS p FROM marathon_queue WHERE user_id = ?').bind(u.id).first<{ n: number; p: number }>();
    if ((n?.n ?? 0) >= QUEUE_MAX) throw bad(`В очереди не больше ${QUEUE_MAX} тайтлов`);
    await env.DB.prepare('INSERT OR IGNORE INTO marathon_queue (user_id, anime_id, position, added_at) VALUES (?, ?, ?, ?)').bind(u.id, animeId, (n?.p ?? 0) + 1, now()).run();
    return json(await loadQueue(env, u.id));
  });

  router.put('/api/queue', async (req, { env }) => {
    const u = await requireUser(req, env);
    const b = await body<{ ids?: unknown }>(req);
    if (!Array.isArray(b.ids) || b.ids.length > QUEUE_MAX || !b.ids.every((x) => posId(x))) throw bad('ids');
    const ids = [...new Set(b.ids.map(Number))];
    const have = new Set((await env.DB.prepare('SELECT anime_id FROM marathon_queue WHERE user_id = ?').bind(u.id).all<{ anime_id: number }>()).results.map((r) => r.anime_id));
    if (ids.length !== have.size || !ids.every((x) => have.has(x))) throw bad('Порядок не совпадает с очередью: обнови страницу');
    await env.DB.batch(ids.map((x, i) => env.DB.prepare('UPDATE marathon_queue SET position = ? WHERE user_id = ? AND anime_id = ?').bind(i + 1, u.id, x)));
    return json(await loadQueue(env, u.id));
  });

  router.del('/api/queue/:id', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const animeId = posId(id);
    if (!animeId) throw bad('id');
    await env.DB.prepare('DELETE FROM marathon_queue WHERE user_id = ? AND anime_id = ?').bind(u.id, animeId).run();
    return json(await loadQueue(env, u.id));
  });

  // ---------- Подписка на календарь ----------
  router.get('/api/me/calendar-feed', async (req, { env }) => {
    const u = await requireUser(req, env);
    const r = await env.DB.prepare('SELECT token_hint, created_at, last_fetch_at FROM calendar_feeds WHERE user_id = ?').bind(u.id).first<{ token_hint: string; created_at: number; last_fetch_at: number | null }>();
    return json({ feed: r ? { hint: r.token_hint, createdAt: r.created_at, lastFetchAt: r.last_fetch_at } : null });
  });

  /** Новая ссылка (старая перестаёт работать). Полная ссылка возвращается только здесь. */
  router.post('/api/me/calendar-feed', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    await limitAction(env, 'ics:' + u.id, 10, 3600, 'Слишком часто: попробуй через час');
    const token = randomToken();
    await env.DB.prepare('INSERT INTO calendar_feeds (user_id, token_hash, token_hint, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, token_hint = excluded.token_hint, created_at = excluded.created_at, last_fetch_at = NULL')
      .bind(u.id, await sha256(token), token.slice(0, 6), now()).run();
    const origin = url.hostname === 'localhost' ? url.origin : 'https://' + url.host;
    return json({ url: `${origin}/api/cal/${token}.ics`, hint: token.slice(0, 6) });
  });

  router.del('/api/me/calendar-feed', async (req, { env }) => {
    const u = await requireUser(req, env);
    await env.DB.prepare('DELETE FROM calendar_feeds WHERE user_id = ?').bind(u.id).run();
    return json({ ok: true });
  });

  /** Сам календарь: без входа, по секретной ссылке. Серии тайтлов из «Смотрю» и «В планах» на ближайшую неделю. */
  router.get('/api/cal/:file', async (req, { env, url }, { file }) => {
    const m = /^([0-9a-f]{48})\.ics$/.exec(file);
    if (!m) throw notFound('Календарь не найден');
    const feed = await env.DB.prepare('SELECT user_id, last_fetch_at FROM calendar_feeds WHERE token_hash = ?').bind(await sha256(m[1])).first<{ user_id: number; last_fetch_at: number | null }>();
    if (!feed) throw notFound('Календарь не найден');
    const t = now();
    if (!feed.last_fetch_at || feed.last_fetch_at < t - 3600) await env.DB.prepare('UPDATE calendar_feeds SET last_fetch_at = ? WHERE user_id = ?').bind(t, feed.user_id).run();
    const rows = (await env.DB.prepare("SELECT anime_id, title, url, duration_min FROM entries WHERE user_id = ? AND status IN ('watching', 'planned') AND notify = 1").bind(feed.user_id).all<{ anime_id: number; title: string; url: string; duration_min: number | null }>()).results;
    const mine = new Map(rows.map((r) => [r.anime_id, r]));
    let items: { id: number; episode: number; next: number }[] = [];
    try { items = (await schedule(false)).filter((s) => mine.has(s.id) && s.next > t - DAY); } catch { /* пустой календарь лучше ошибки */ }
    const events = items.slice(0, 500).map((s) => { const e = mine.get(s.id)!; return { id: s.id, episode: s.episode, at: s.next, minutes: e.duration_min || 24, title: e.title, url: e.url }; });
    const origin = url.hostname === 'localhost' ? url.origin : 'https://' + url.host;
    return new Response(buildIcs(events, origin, t), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="nya-anime.ics"' } });
  });

  // ---------- Оценки серий ----------
  router.get('/api/anime/:id/episode-ratings', async (req, { env }, { id }) => {
    const animeId = posId(id);
    if (!animeId) throw bad('id');
    const u = await currentUser(req, env);
    const [agg, mine] = await Promise.all([
      env.DB.prepare('SELECT episode, AVG(score) AS avg, COUNT(*) AS n FROM episode_ratings WHERE anime_id = ? GROUP BY episode ORDER BY episode LIMIT 5000').bind(animeId).all<{ episode: number; avg: number; n: number }>(),
      u ? env.DB.prepare('SELECT episode, score FROM episode_ratings WHERE anime_id = ? AND user_id = ?').bind(animeId, u.id).all<{ episode: number; score: number }>() : Promise.resolve({ results: [] as { episode: number; score: number }[] }),
    ]);
    return json({ items: agg.results.map((r) => ({ episode: r.episode, avg: Math.round(r.avg * 100) / 100, count: r.n })), mine: Object.fromEntries(mine.results.map((r) => [r.episode, r.score])) });
  });

  router.put('/api/anime/:id/episode-ratings', async (req, { env }, { id }) => {
    const u = await requireUser(req, env);
    const animeId = posId(id);
    if (!animeId) throw bad('id');
    const b = await body<{ episode?: unknown; score?: unknown }>(req);
    const ep = epNum(b.episode);
    if (!ep) throw bad('Некорректный номер серии');
    if (b.score !== null && !(typeof b.score === 'number' && Number.isInteger(b.score) && b.score >= 1 && b.score <= 5)) throw bad('Оценка: от 1 до 5');
    const e = await getEntry(env, u.id, animeId);
    if (!e || ep > Math.max(e.episode, e.status === 'completed' ? (e.episodes_total || e.episode) : 0)) throw bad('Оценить можно только просмотренную серию');
    await limitAction(env, 'eprate:' + u.id, 120, 3600, 'Слишком много оценок подряд: попробуй позже');
    if (b.score === null) await env.DB.prepare('DELETE FROM episode_ratings WHERE user_id = ? AND anime_id = ? AND episode = ?').bind(u.id, animeId, ep).run();
    else await env.DB.prepare('INSERT INTO episode_ratings (user_id, anime_id, episode, score, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, anime_id, episode) DO UPDATE SET score = excluded.score, at = excluded.at').bind(u.id, animeId, ep, b.score, now()).run();
    const r = await env.DB.prepare('SELECT AVG(score) AS avg, COUNT(*) AS n FROM episode_ratings WHERE anime_id = ? AND episode = ?').bind(animeId, ep).first<{ avg: number | null; n: number }>();
    return json({ episode: ep, score: b.score, avg: r?.avg ? Math.round(r.avg * 100) / 100 : null, count: r?.n ?? 0 });
  });
}

/** Раз в неделю: напоминание о тайтлах в «Смотрю»/«Отложено» без отметок 3–8 недель. Одно уведомление на человека в неделю. */
export async function staleReminders(env: Env, t = now()) {
  const rows = (await env.DB.prepare(`SELECT e.user_id, COUNT(*) AS n,
      (SELECT json_object('url', x.url, 'title', x.title, 'poster', x.poster) FROM entries x WHERE x.user_id = e.user_id AND x.status IN ('watching', 'paused')
        AND x.updated_at BETWEEN ?1 AND ?2 AND NOT EXISTS (SELECT 1 FROM dismissed d WHERE d.user_id = x.user_id AND d.anime_id = x.anime_id AND d.kind = 'stale' AND d.created_at > ?3)
        ORDER BY x.updated_at DESC LIMIT 1) AS first
    FROM entries e WHERE e.status IN ('watching', 'paused') AND e.updated_at BETWEEN ?1 AND ?2
      AND NOT EXISTS (SELECT 1 FROM dismissed d WHERE d.user_id = e.user_id AND d.anime_id = e.anime_id AND d.kind = 'stale' AND d.created_at > ?3)
    GROUP BY e.user_id LIMIT 20000`).bind(t - 56 * DAY, t - STALE_DAYS * DAY, t - 60 * DAY).all<{ user_id: number; n: number; first: string }>()).results;
  const week = Math.floor(t / (7 * DAY));
  for (const r of rows) {
    let anime: unknown = null;
    try { anime = JSON.parse(r.first); } catch { continue; }
    await pushNotice(env, { userId: r.user_id, kind: 'stale', data: { count: r.n, anime }, dedupe: 'stale:' + week }).catch(() => {});
  }
  return rows.length;
}
