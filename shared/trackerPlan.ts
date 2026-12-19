// Трекер+: темп просмотра, прогноз окончания, план «догнать онгоинг», ночной лимит. Чистые функции — общие для сервера и клиента.

const DAY = 86400;
export const PACE_WINDOW_DAYS = 14;
/** Через сколько дней без отметок тайтл в «Смотрю»/«Отложено» считается заброшенным. */
export const STALE_DAYS = 21;

/** Серий в день за окно (по умолчанию две недели). */
export const pacePerDay = (episodes: number, windowDays = PACE_WINDOW_DAYS) => (windowDays > 0 && episodes > 0 ? episodes / windowDays : 0);

/** Когда досмотришь remaining серий при темпе pace (серий в день). null — темпа нет. */
export function forecastAt(remaining: number, pace: number, now: number): number | null {
  if (remaining <= 0) return now;
  if (!(pace > 0)) return null;
  return now + Math.ceil(remaining / pace) * DAY;
}

export interface CatchUp {
  /** На сколько вышедших серий отстаёшь. */
  behind: number;
  /** Ориентировочная дата последней серии (выход раз в неделю). */
  finaleAt: number;
  /** Сколько дней до финала. */
  days: number;
  /** Сколько серий в день смотреть, чтобы к финалу не отставать (минимум 1, если отставание есть). */
  perDay: number;
  /** То же в неделю — для небольшого отставания. */
  perWeek: number;
}

/** План для онгоинга: отставание делим на дни до финала. Без даты следующей серии или для завершённого — null. */
export function catchUp(o: { episode: number; aired: number; total: number; nextAt: number | null; now: number }): CatchUp | null {
  const { episode, aired, total, nextAt, now } = o;
  if (!nextAt || !(total > aired) || aired <= 0) return null;
  const behind = Math.max(0, aired - episode);
  if (!behind) return null;
  const finaleAt = nextAt + Math.max(0, total - aired - 1) * 7 * DAY;
  const days = Math.max(1, Math.ceil((finaleAt - now) / DAY));
  return { behind, finaleAt, days, perDay: Math.max(1, Math.ceil(behind / days)), perWeek: Math.max(1, Math.ceil(behind / Math.max(1, days / 7))) };
}

/** Ночной лимит: ночь — с 23:00 до 05:00 по местному времени; «ночь» относится к дате вечера. */
export const isNight = (d: Date) => d.getHours() >= 23 || d.getHours() < 5;
export function nightKey(d: Date) {
  const x = new Date(d.getTime() - (d.getHours() < 5 ? DAY * 1000 : 0));
  return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`;
}
