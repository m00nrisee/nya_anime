// Клавиши плеера на странице сайта. Сам плеер — чужой iframe, нажатия внутри него сайту не видны.
export type PlayerKey = 'toggle' | 'fullscreen' | 'rewind' | 'forward' | 'louder' | 'quieter' | 'mute';
const KEYS: Record<string, PlayerKey> = {
  Space: 'toggle', KeyF: 'fullscreen', ArrowLeft: 'rewind', ArrowRight: 'forward', ArrowUp: 'louder', ArrowDown: 'quieter', KeyM: 'mute',
};
/** По месту клавиши, а не по букве: F работает и в русской раскладке. */
export function playerKey(e: Pick<KeyboardEvent, 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>): PlayerKey | null {
  return e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ? null : KEYS[e.code] ?? null;
}

const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox]';
const OPEN_LIST = '[role=listbox], [role=menu], [role=slider], [aria-haspopup][aria-expanded=true]';
/** Человек печатает, выбирает в списке или открыто окно — клавиши не трогаем. */
export function keysBusy(target: EventTarget | null): boolean {
  if (document.querySelector('[role=dialog]')) return true;
  return target instanceof Element && !!target.closest(FIELD + ', ' + OPEN_LIST);
}

// Пробел нажимает кнопку, до которой дошли клавишей Tab. После щелчка мышью фокус тоже остаётся на кнопке,
// но тогда человек ждёт паузу, а не повторного нажатия.
let byTab = false;
export function trackFocusSource() {
  const key = (e: KeyboardEvent) => { if (e.key === 'Tab') byTab = true; };
  const pointer = () => { byTab = false; };
  document.addEventListener('keydown', key, true);
  document.addEventListener('pointerdown', pointer, true);
  return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', pointer, true); };
}
export const spacePressesControl = (target: EventTarget | null) =>
  byTab && target instanceof Element && !!target.closest('button, a[href], summary, input, [role=button], [role=checkbox], [role=switch], [role=tab]');
