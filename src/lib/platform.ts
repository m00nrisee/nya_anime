// Клиентская логика для истории, статистики, коллекций, филлеров и уведомлений (FRONTEND-001).
import type { PlatformRecommendation, StatsBucket } from '../../shared/platform';
import type { Guide } from '../../shared/types';

import { MONTH_GEN } from './format';
import { zoneOffset } from './zone';

/** Сегодняшняя дата в поясе пользователя (сервер считает дни в нём же). */
export const todayTashkent = (now = Date.now()) => new Date(now + zoneOffset(Math.floor(now / 1000)) * 1000).toISOString().slice(0, 10);
export const shiftDay = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export type PeriodPreset = '7d' | '30d' | '90d' | 'year' | 'custom';
export const PRESETS: { id: Exclude<PeriodPreset, 'custom'>; label: string }[] = [
  { id: '7d', label: '7 дней' }, { id: '30d', label: '30 дней' }, { id: '90d', label: '3 месяца' }, { id: 'year', label: 'Этот год' },
];
/** Период и подходящая детализация для пресета; сервер ограничивает day до 366 дней. */
export function presetRange(p: Exclude<PeriodPreset, 'custom'>, now = Date.now()): { from: string; to: string; bucket: StatsBucket } {
  const to = todayTashkent(now);
  if (p === '7d') return { from: shiftDay(to, -6), to, bucket: 'day' };
  if (p === '30d') return { from: shiftDay(to, -29), to, bucket: 'day' };
  if (p === '90d') return { from: shiftDay(to, -89), to, bucket: 'week' };
  return { from: to.slice(0, 4) + '-01-01', to, bucket: 'month' };
}
/** Детализация для произвольного периода, укладывающаяся в лимиты сервера. */
export function bucketFor(from: string, to: string): StatsBucket {
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  return days <= 62 ? 'day' : days <= 366 ? 'week' : 'month';
}
export function validRange(from: string, to: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return 'Укажи обе даты';
  if (from > to) return 'Начало позже конца';
  if ((Date.parse(to) - Date.parse(from)) / 86400000 + 1 > 1830) return 'Период не длиннее 5 лет';
  return null;
}

/** null с сервера — «нет данных», 0 — настоящий ноль. */
export const orNoData = (n: number | null, f: (x: number) => string | number = (x) => x) => (n === null ? 'нет данных' : f(n));
export const hours = (minutes: number) => Math.round((minutes / 60) * 10) / 10;

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export function pointLabel(key: string, bucket: StatsBucket) {
  if (bucket === 'month') return MONTHS[Number(key.slice(5, 7)) - 1] + (key.slice(0, 4) !== todayTashkent().slice(0, 4) ? ' ' + key.slice(2, 4) : '');
  const d = Number(key.slice(8, 10)), m = MONTHS[Number(key.slice(5, 7)) - 1];
  return bucket === 'week' ? `с ${d} ${m}` : `${d} ${m}`;
}
export function dayLabel(day: string) {
  const t = todayTashkent();
  if (day === t) return 'Сегодня';
  if (day === shiftDay(t, -1)) return 'Вчера';
  const d = new Date(day + 'T00:00:00Z');
  return `${d.getUTCDate()} ${MONTH_GEN[d.getUTCMonth()]}${day.slice(0, 4) !== t.slice(0, 4) ? ' ' + day.slice(0, 4) + ' года' : ''}`;
}
/** Группирует уже отсортированные элементы по дням, сохраняя порядок. */
export function groupByDay<T extends { day: string }>(items: T[]): { day: string; items: T[] }[] {
  const out: { day: string; items: T[] }[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (last && last.day === it.day) last.items.push(it);
    else out.push({ day: it.day, items: [it] });
  }
  return out;
}

/** Непрерывный блок полных филлеров сразу после текущей серии (пересказы не трогаем). */
export function fillersAhead(guide: Pick<Guide, 'fillers'>, episode: number, total: number | null): number[] {
  const set = new Set(guide.fillers.filter((f) => f.kind === 'filler').map((f) => f.ep));
  const out: number[] = [];
  for (let ep = episode + 1; set.has(ep) && (!total || ep <= total) && out.length < 200; ep++) out.push(ep);
  return out;
}
export const rangeText = (eps: number[]) => (eps.length === 1 ? `${eps[0]}-ю серию` : `серии ${eps[0]}–${eps[eps.length - 1]}`);

/** Перемещение элемента в списке коллекции; возвращает новый порядок id. */
export function moveId(ids: number[], id: number, delta: -1 | 1): number[] {
  const i = ids.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const next = ids.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function signalLabel(r: Pick<PlatformRecommendation, 'signals'>): string | null {
  return r.signals?.includes('community') ? 'Похожие зрители' : null;
}

export const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: h, label: String(h).padStart(2, '0') + ':00' }));
