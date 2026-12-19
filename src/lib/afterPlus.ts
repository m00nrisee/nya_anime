// Общая обработка «+1 серия»: пропущенные филлеры и ночной лимит.
import { isNight, nightKey } from '../../shared/trackerPlan';
import { getPrefs } from './prefs';

const KEY = 'nya:night';

/** Ночной лимит: считает серии за эту ночь в браузере. Возвращает предупреждение, если лимит превышен. */
export function noteNightEpisode(n = 1, at = new Date()): string | null {
  const limit = getPrefs().nightLimit;
  if (!limit || !isNight(at)) return null;
  const key = nightKey(at);
  let count = 0;
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); count = s.key === key ? Number(s.count) || 0 : 0; } catch { /* нет хранилища */ }
  count += n;
  try { localStorage.setItem(KEY, JSON.stringify({ key, count })); } catch { /* приватный режим */ }
  if (count < limit) return null;
  return count === limit ? `Это ${limit}-я серия за ночь — твой лимит. Может, пора спать?` : `Уже ${count} серий за ночь при лимите ${limit}. Сон тоже важен.`;
}

/** Текст о пропущенных филлерах после «+1». */
export function skippedText(eps?: number[]): string | null {
  if (!eps?.length) return null;
  const range = eps.length === 1 ? `${eps[0]}` : `${eps[0]}–${eps[eps.length - 1]}`;
  return `Филлеры пропущены: ${eps.length === 1 ? 'серия' : 'серии'} ${range}`;
}
