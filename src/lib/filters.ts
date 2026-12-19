// Фильтры контента на стороне браузера: скрытие нецензурных слов.
import { currentPrefs } from './prefs';

// Корень слова с начала слова (с приставками), чтобы не задевать обычные слова вроде «рубля» или «колебать»
const PREFIX = '(?:за|вы|у|до|на|при|от|отъ|под|подъ|раз|разъ|рас|про|съ|въ|по|недо|о|об|объ|из|с|долбо)?';
const ROOT = '(?:х[уy][йияеёю]|пизд|[её]б(?:а|ан|ат|ал|л|ну|у|ош|ыр|ись)|бля|сук[аио]|мудак|мудил|пид[оа]р|залуп|гандон|шлюх|манда)';
const MAT = new RegExp(`(?<![\\p{L}])${PREFIX}${ROOT}[\\p{L}]*`, 'giu');

/** Заменяет нецензурное слово первой буквой и звёздочками. */
export function maskProfanity(text: string) {
  return text.replace(MAT, (w) => w[0] + '*'.repeat(Math.max(2, w.length - 1)));
}

/** Текст пользователя с учётом настройки «Скрывать мат». */
export const cleanText = (text: string) => (currentPrefs().profanity ? maskProfanity(text) : text);

/** OVA, ONA, спешлы, клипы — то, что можно спрятать настройкой «Без OVA и спешлов». */
export const isExtra = (kind: string | null | undefined) => !!kind && /ova|ona|спешл|special|клип|music|рекл|cm|pv/i.test(kind);
/** Отфильтровать список тайтлов по настройке «Без OVA и спешлов». */
export const withoutExtras = <T extends { kind?: string | null }>(items: T[]) => (currentPrefs().hideExtras ? items.filter((x) => !isExtra(x.kind)) : items);
