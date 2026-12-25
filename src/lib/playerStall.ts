/** Источник замолчал посреди серии: сколько секунд ждать, прежде чем открыть её заново с того же места.
 * Ожидание длинное, чтобы обычная подгрузка успела закончиться сама, и растёт с каждой попыткой. */
const WAITS = [20, 45, 90] as const;
/** Сеть вернулась: источнику остаётся несколько секунд ожить самому. */
export const ONLINE_GRACE = 6;
/** Столько просмотренного после перезапуска означает, что он помог и счёт попыток начинается заново. */
const RECOVERED = 60;
export type Restarts = { count: number; position: number };

export const stallWait = (count: number): number | null => WAITS[count] ?? null;
export const shouldRestart = (silent: number, count: number, online: boolean, visible: boolean) => {
  const wait = stallWait(count);
  return online && visible && wait !== null && silent >= wait;
};
/** Секунды тишины после возвращения сети: раньше обычного срока, но не сразу. */
export const silentAfterOnline = (silent: number, count: number) => Math.max(silent, (stallWait(count) ?? 0) - ONLINE_GRACE);
export const nextRestart = (old: Restarts, position: number): Restarts =>
  ({ count: Math.abs(position - old.position) >= RECOVERED ? 1 : old.count + 1, position });
export const restartCount = (old: Restarts, position: number) => Math.abs(position - old.position) >= RECOVERED ? 0 : old.count;
