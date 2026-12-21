export const plural = (n: number, a: string, b: string, c: string) =>
  n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;

export const eps = (n: number) => `${n} ${plural(n, 'серия', 'серии', 'серий')}`;

import { zoneOffset } from './zone';

/** Время в часовом поясе пользователя (из настроек; у гостя — пояс браузера). Поля читать через getUTC*. */
export const tash = (unix: number) => new Date((unix + zoneOffset(unix)) * 1000);
export const hhmm = (unix: number) => {
  const d = tash(unix);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};
export const dayIndex = (unix: number) => Math.floor((unix + zoneOffset(unix)) / 86400);
export const WEEKDAY = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
export const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
export const MONTH_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export function countdown(sec: number) {
  if (sec <= 0) return 'уже вышла';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  // Неразрывные пробелы: «6 д 22 ч» не разваливается на строки
  if (d > 0) return `${d}\u00a0д\u00a0${h}\u00a0ч`;
  if (h > 0) return `${h}\u00a0ч\u00a0${String(m).padStart(2, '0')}\u00a0мин`;
  return `${m}\u00a0мин`;
}

export const ord = (n: number) => `${n}-я`;

/** Год к дате словами: в текущем году не пишем, иначе «2025 года» («10 ноября 2025 года»). */
export const yearTail = (year: number, nowYear = tash(Math.floor(Date.now() / 1000)).getUTCFullYear()) => (year === nowYear ? '' : ` ${year} года`);
/** «2026-11-10» → «10 ноября», дата прошлого года → «10 ноября 2025 года». */
export const dayWords = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTH_GEN[m - 1]}${yearTail(y)}`;
};
export const fmtDate = (unix: number) => {
  const d = tash(unix);
  return `${d.getUTCDate()} ${MONTH_GEN[d.getUTCMonth()]}${yearTail(d.getUTCFullYear())}`;
};

/** «5 мин назад», «вчера», «12 марта» — для комментариев и сообщений. */
export function ago(unix: number, nowSec = Math.floor(Date.now() / 1000)) {
  const d = nowSec - unix;
  if (d < 60) return 'только что';
  if (d < 3600) return `${Math.floor(d / 60)} мин назад`;
  if (d < 86400) return `${Math.floor(d / 3600)} ч назад`;
  if (dayIndex(nowSec) - dayIndex(unix) === 1) return 'вчера, ' + hhmm(unix);
  const t = tash(unix);
  return `${t.getUTCDate()} ${MONTH_GEN[t.getUTCMonth()]}${yearTail(t.getUTCFullYear(), tash(nowSec).getUTCFullYear())}`;
}

/** 14722800 → «14,7 млн», 8420 → «8,4 тыс.» */
export function compactNum(n: number) {
  const f = (v: number) => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toString().replace('.', ',');
  if (n >= 1e6) return f(n / 1e6) + ' млн';
  if (n >= 1e3) return f(n / 1e3) + ' тыс.';
  return String(n);
}
