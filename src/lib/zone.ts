// Часовой пояс, в котором сайт показывает время: у вошедшего — из настроек, у гостя — пояс браузера.
import { DEFAULT_TZ, isTimeZone, tzOffset } from '../../shared/timezone';

const browser = (() => { try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; return isTimeZone(z) ? z : DEFAULT_TZ; } catch { return DEFAULT_TZ; } })();
let zone = browser;

export const browserZone = () => browser;
export const currentZone = () => zone;
/** Вызывается при входе и смене настройки; null — гость. */
export function setZone(tz: string | null | undefined) { zone = tz && isTimeZone(tz) ? tz : browser; }
/** Смещение текущего пояса от UTC в секундах. */
export const zoneOffset = (at?: number) => tzOffset(zone, at);
/** Календарный день YYYY-MM-DD в поясе пользователя. */
export const dayOf = (at: number) => new Date((at + zoneOffset(at)) * 1000).toISOString().slice(0, 10);
