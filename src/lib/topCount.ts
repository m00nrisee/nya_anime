// Количество тайтлов в топе (контракт BUG-006, REPAIR-005).
// count не передаём («Авто»): сервер возьмёт число из текста запроса («топ-10»),
// при пересборке — прежнее число, иначе 20. Явный count имеет приоритет, допустимо 1..50.

export const COUNT_CHOICES = [5, 10, 20, 30, 50] as const;
export type CountChoice = 'auto' | number;

export const isValidCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 50;

/** Тело запроса сборки: count только если выбран явно. */
export function topBuildBody<T extends Record<string, unknown>>(base: T, choice: CountChoice): T & { count?: number } {
  return choice !== 'auto' && isValidCount(choice) ? { ...base, count: choice } : base;
}

/** «7 из 10 — подходящих больше не нашлось» или null, если всё набрано / число неизвестно. */
export function shortfallText(found: number, requested: number | undefined): string | null {
  if (!isValidCount(requested) || found >= requested) return null;
  return `Нашлось ${found} из ${requested}: больше подходящих под запрос нет.`;
}
