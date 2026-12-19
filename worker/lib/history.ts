// BACKEND-002: история просмотров и статистика за период. Чистые функции — без базы, для тестов.
import type { HistoryItem, PeriodStats, StatsBucket, StatsCoverage, StatsPoint } from '../../shared/platform';
import { BANNED_GENRES } from './yani';

/** Сдвиг по умолчанию — Ташкент (UTC+5). Для пользователя передаётся его смещение (userOffset). */
export const TZ = 18000;
const DAY = 86400;
const demographic = new Set(['Сёнэн', 'Сэйнэн', 'Сёдзё', 'Дзёсэй']);

/** YYYY-MM-DD → unix-время начала этого дня в поясе пользователя; null для неверной даты. */
export function parseDay(s: unknown, off = TZ): number | null {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d);
  if (y < 2000 || y > 2100 || new Date(ms).toISOString().slice(0, 10) !== s) return null;
  return ms / 1000 - off;
}
export const dayOf = (at: number, off = TZ) => new Date((at + off) * 1000).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY * 1000).toISOString().slice(0, 10);
/** Понедельник недели дня. */
export function weekKey(day: string) {
  const wd = new Date(day + 'T00:00:00Z').getUTCDay(); // 0 — воскресенье
  return addDays(day, -((wd + 6) % 7));
}
export const bucketKey = (day: string, b: StatsBucket) => (b === 'day' ? day : b === 'week' ? weekKey(day) : day.slice(0, 7));
/** Последний день интервала с данным ключом. */
function bucketEnd(key: string, b: StatsBucket) {
  if (b === 'day') return key;
  if (b === 'week') return addDays(key, 6);
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export const HISTORY_PAGE = 50;
export const HISTORY_MAX = 100;
export const PERIOD_LIMIT: Record<StatsBucket, number> = { day: 366, week: 1830, month: 1830 };

/** Курсор истории: время и id строки последнего элемента страницы. */
export const encodeCursor = (at: number, id: number) => `${at}.${id}`;
export function decodeCursor(s: string | null): { at: number; id: number } | null | undefined {
  if (s === null || s === '') return null;
  const m = /^(\d{1,12})\.(\d{1,15})$/.exec(s);
  if (!m) return undefined;
  return { at: Number(m[1]), id: Number(m[2]) };
}

export interface HistoryRow { id: number; anime_id: number; episode: number; minutes: number; at: number; filler_skipped: number | null; title: string | null; url: string | null; poster: string | null }
export const toHistoryItem = (r: HistoryRow, off = TZ): HistoryItem => ({
  id: r.id, animeId: r.anime_id, episode: r.episode, minutes: r.minutes, at: r.at, day: dayOf(r.at, off),
  fillerSkipped: !!r.filler_skipped, title: r.title, url: r.url, poster: r.poster,
});

/** Одна серия: первый зачёт (повторы не удваиваются). filler — 1, если серия только пропущена как филлер. */
export interface PeriodRow { anime_id: number; episode: number; at: number; minutes: number; filler: number }

export interface PeriodInput {
  from: string; to: string; bucket: StatsBucket;
  since: number | null;           // время первой записи истории пользователя
  rows: PeriodRow[];              // серии, впервые зачтённые в периоде
  completed: number;
  genres: ReadonlyMap<number, string | null>; // anime_id → JSON жанров из трекера
  /** Смещение часового пояса пользователя; по умолчанию Ташкент. */
  offset?: number;
}

export function summarizePeriod(p: PeriodInput): PeriodStats {
  const off = p.offset ?? TZ;
  const historySince = p.since === null ? null : dayOf(p.since, off);
  const coverage: StatsCoverage = historySince === null || p.to < historySince ? 'none' : p.from >= historySince ? 'full' : 'partial';
  const points = new Map<string, StatsPoint>();
  for (let d = p.from; d <= p.to; d = addDays(d, 1)) {
    const key = bucketKey(d, p.bucket);
    if (points.has(key)) continue;
    const known = coverage !== 'none' && bucketEnd(key, p.bucket) >= historySince!;
    points.set(key, { key, episodes: known ? 0 : null, minutes: known ? 0 : null });
  }
  if (coverage === 'none') {
    return { from: p.from, to: p.to, bucket: p.bucket, coverage, historySince, episodes: null, minutes: null, titles: null,
      completed: p.completed > 0 ? p.completed : null, skippedFillers: null, activeDays: null, series: [...points.values()], genres: [] };
  }
  let episodes = 0, minutes = 0, skipped = 0;
  const days = new Set<string>(), titles = new Set<number>();
  for (const r of p.rows) {
    const day = dayOf(r.at, off);
    if (day < p.from || day > p.to || !Number.isSafeInteger(r.episode) || r.episode < 1) continue;
    const mins = Number.isFinite(r.minutes) ? Math.max(0, r.minutes) : 0;
    episodes++; minutes += mins;
    if (r.filler) skipped++;
    days.add(day); titles.add(r.anime_id);
    const pt = points.get(bucketKey(day, p.bucket));
    if (pt) { pt.episodes = (pt.episodes ?? 0) + 1; pt.minutes = (pt.minutes ?? 0) + mins; }
  }
  const g = new Map<string, number>();
  for (const id of titles) {
    try {
      const parsed: unknown = JSON.parse(p.genres.get(id) || '[]');
      if (Array.isArray(parsed)) for (const x of new Set(parsed)) if (typeof x === 'string' && !demographic.has(x) && !BANNED_GENRES.has(x)) g.set(x, (g.get(x) ?? 0) + 1);
    } catch { /* старая запись */ }
  }
  return {
    from: p.from, to: p.to, bucket: p.bucket, coverage, historySince, episodes, minutes, titles: titles.size, completed: p.completed,
    skippedFillers: skipped, activeDays: days.size, series: [...points.values()],
    genres: [...g].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru')).slice(0, 8).map(([name, count]) => ({ name, count })),
  };
}

/** Проверка запроса на пропуск филлеров: только известные полные филлеры, ещё не зачтённые серии. */
export function validateFillerSkip(
  raw: unknown, fillers: readonly { ep: number; kind: string }[], logged: ReadonlySet<number>, total: number | null,
): { episodes: number[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 200) return { error: 'Нужен список от 1 до 200 серий' };
  const known = new Set(fillers.filter((f) => f.kind === 'filler').map((f) => f.ep));
  const out = new Set<number>();
  const wrong: number[] = [];
  for (const v of raw) {
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1) return { error: 'Номера серий — целые числа от 1' };
    if (!known.has(v) || (total && v > total)) wrong.push(v);
    else if (!logged.has(v)) out.add(v);
  }
  if (wrong.length) return { error: 'Не филлеры по гайду: ' + wrong.slice(0, 10).join(', ') };
  return { episodes: [...out].sort((a, b) => a - b) };
}

/** До какой серии продвинуть трекер: непрерывный блок пропущенных филлеров сразу после текущей серии. */
export function advanceThrough(current: number, skipped: ReadonlySet<number>) {
  let ep = current;
  while (skipped.has(ep + 1)) ep++;
  return ep;
}
