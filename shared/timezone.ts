// Часовой пояс пользователя: имя IANA (Asia/Tashkent) и смещение от UTC в секундах.
// Смещение берём на текущий момент: для поясов с летним временем история за прошлые
// месяцы может сдвинуться на час — для календарных дней это допустимо.

export const DEFAULT_TZ = 'Asia/Tashkent';
/** Смещение Ташкента; используется там, где пользователь неизвестен (cron отчётов, гости). */
export const DEFAULT_OFFSET = 5 * 3600;

export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length < 3 || tz.length > 64 || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+){0,2}$/.test(tz)) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

const cache = new Map<string, Intl.DateTimeFormat>();

/** Смещение пояса от UTC в секундах на момент at (unix-секунды). Неизвестный пояс — Ташкент. */
export function tzOffset(tz: string | null | undefined, at = Math.floor(Date.now() / 1000)): number {
  const name = tz && isTimeZone(tz) ? tz : DEFAULT_TZ;
  let f = cache.get(name);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    cache.set(name, f);
  }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(at * 1000))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second) / 1000;
  return Math.round((local - at) / 60) * 60;
}

/** «UTC+5», «UTC−3:30». */
export function offsetLabel(off: number) {
  const sign = off < 0 ? '−' : '+';
  const a = Math.abs(off), h = Math.floor(a / 3600), m = Math.round((a % 3600) / 60);
  return `UTC${sign}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`;
}

/** Часто нужные пояса: СНГ, Европа, Азия, Америка. Любой другой корректный пояс сервер тоже примет. */
export const TIMEZONES: { tz: string; city: string }[] = [
  { tz: 'Europe/Kaliningrad', city: 'Калининград' },
  { tz: 'Europe/Moscow', city: 'Москва, Санкт-Петербург' },
  { tz: 'Europe/Minsk', city: 'Минск' },
  { tz: 'Europe/Kyiv', city: 'Киев' },
  { tz: 'Europe/Chisinau', city: 'Кишинёв' },
  { tz: 'Europe/Samara', city: 'Самара' },
  { tz: 'Asia/Tbilisi', city: 'Тбилиси' },
  { tz: 'Asia/Yerevan', city: 'Ереван' },
  { tz: 'Asia/Baku', city: 'Баку' },
  { tz: 'Asia/Yekaterinburg', city: 'Екатеринбург' },
  { tz: 'Asia/Tashkent', city: 'Ташкент, Самарканд' },
  { tz: 'Asia/Dushanbe', city: 'Душанбе' },
  { tz: 'Asia/Ashgabat', city: 'Ашхабад' },
  { tz: 'Asia/Almaty', city: 'Алматы, Астана' },
  { tz: 'Asia/Bishkek', city: 'Бишкек' },
  { tz: 'Asia/Omsk', city: 'Омск' },
  { tz: 'Asia/Novosibirsk', city: 'Новосибирск' },
  { tz: 'Asia/Krasnoyarsk', city: 'Красноярск' },
  { tz: 'Asia/Irkutsk', city: 'Иркутск' },
  { tz: 'Asia/Yakutsk', city: 'Якутск' },
  { tz: 'Asia/Vladivostok', city: 'Владивосток' },
  { tz: 'Asia/Magadan', city: 'Магадан' },
  { tz: 'Asia/Kamchatka', city: 'Петропавловск-Камчатский' },
  { tz: 'Europe/London', city: 'Лондон' },
  { tz: 'Europe/Berlin', city: 'Берлин, Париж, Варшава' },
  { tz: 'Europe/Istanbul', city: 'Стамбул' },
  { tz: 'Asia/Dubai', city: 'Дубай' },
  { tz: 'Asia/Shanghai', city: 'Пекин' },
  { tz: 'Asia/Seoul', city: 'Сеул' },
  { tz: 'Asia/Tokyo', city: 'Токио' },
  { tz: 'America/New_York', city: 'Нью-Йорк' },
  { tz: 'America/Los_Angeles', city: 'Лос-Анджелес' },
  { tz: 'UTC', city: 'UTC' },
];
