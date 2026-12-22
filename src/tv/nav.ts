// Навигация пультом: стрелки двигают фокус к ближайшему элементу в нужную сторону, ОК нажимает, «Назад» — назад.
// Фокусируемые элементы помечены data-tv. Ряд (data-tv-row) помнит, где был фокус, — вернулись в ряд, попали туда же.
import { useEffect } from 'react';

type Dir = 'up' | 'down' | 'left' | 'right';
const KEYS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
// Кнопка «Назад» на пультах: Android TV даёт Escape/GoBack, LG — 461, Samsung — 10009
const BACK_KEYS = new Set(['Escape', 'GoBack', 'BrowserBack', 'Backspace']);
const BACK_CODES = new Set([461, 10009]);

const memory = new WeakMap<Element, Element>();

export const focusables = (root: ParentNode = document) =>
  Array.from(root.querySelectorAll<HTMLElement>('[data-tv]')).filter((el) => {
    if ((el as HTMLButtonElement).disabled || el.closest('[inert],[hidden]')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });

/** Ближайший элемент в сторону dir. Пространство держим «по полосе»: сначала то, что перекрывается по другой оси. */
export function pick(from: DOMRect, dir: Dir, list: HTMLElement[], self?: Element | null): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  const cx = from.left + from.width / 2, cy = from.top + from.height / 2;
  for (const el of list) {
    if (el === self) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2, ey = r.top + r.height / 2;
    let main: number, side: number, overlap: boolean;
    if (dir === 'left' || dir === 'right') {
      main = dir === 'right' ? r.left - from.right : from.left - r.right;
      if ((dir === 'right' ? ex <= cx : ex >= cx) || main < -from.width / 2) continue;
      overlap = r.bottom > from.top + 2 && r.top < from.bottom - 2;
      side = overlap ? 0 : Math.abs(ey - cy);
    } else {
      main = dir === 'down' ? r.top - from.bottom : from.top - r.bottom;
      if ((dir === 'down' ? ey <= cy : ey >= cy) || main < -from.height / 2) continue;
      overlap = r.right > from.left + 2 && r.left < from.right - 2;
      side = overlap ? Math.abs(ex - cx) * 0.3 : Math.abs(ex - cx);
    }
    const score = Math.max(0, main) + side * 2 + (overlap ? 0 : 400);
    if (score < bestScore) { bestScore = score; best = el; }
  }
  return best;
}

export function focusEl(el: HTMLElement | null | undefined) {
  if (!el) return false;
  el.focus({ preventScroll: true });
  reveal(el);
  return true;
}

/** Показать элемент: ряд прокручиваем вбок, страницу — так, чтобы ряд был по центру; вершина страницы — к самому верху. */
function reveal(el: HTMLElement) {
  const row = el.closest<HTMLElement>('[data-tv-row]');
  const track = row?.querySelector<HTMLElement>('[data-tv-track]');
  if (track && track.contains(el)) {
    const pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
    // Карточка в фокусе встаёт в начало ряда (у ряда position: relative — offsetLeft считается от него)
    const max = track.scrollWidth - track.clientWidth;
    track.scrollTo({ left: Math.max(0, Math.min(max, el.offsetLeft - pad)), behavior: 'smooth' });
  }
  const scroller = document.scrollingElement || document.documentElement;
  if (el.closest('[data-tv-top]')) { scroller.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const block = el.closest<HTMLElement>('[data-tv-row]') || el;
  const r = block.getBoundingClientRect();
  const vh = window.innerHeight;
  if (r.top < vh * 0.12 || r.bottom > vh * 0.92) {
    scroller.scrollTo({ top: scroller.scrollTop + r.top - vh * (r.height > vh * 0.6 ? 0.12 : 0.3), behavior: 'smooth' });
  }
}

/** Куда идти, если фокуса нет: на элемент с data-tv-autofocus, иначе на первый. */
export function focusFirst(root: ParentNode = document) {
  const list = focusables(root);
  return focusEl(list.find((el) => el.hasAttribute('data-tv-autofocus')) || list.find((el) => !el.closest('.tv-rail')) || list[0]);
}

let lastMain: HTMLElement | null = null;

/** Карточка, уехавшая за край своего ряда: доступна только соседям из того же ряда. */
function clipped(el: HTMLElement) {
  const track = el.closest<HTMLElement>('[data-tv-track]');
  if (!track) return false;
  const t = track.getBoundingClientRect(), r = el.getBoundingClientRect();
  return r.right <= t.left + 8 || r.left >= t.right - 8;
}

export function moveFocus(dir: Dir) {
  const cur = document.activeElement as HTMLElement | null;
  const list = focusables();
  if (!cur || !cur.hasAttribute('data-tv')) return focusFirst();
  const trap = cur.closest('[data-tv-trap]') || document.querySelector('[data-tv-trap]');
  const inRail = !!cur.closest('.tv-rail');
  // Меню слева: из него вправо — обратно туда, где был фокус; в меню — только стрелкой влево
  if (!trap && inRail && dir === 'right') return leaveRail();
  const curRow = cur.closest('[data-tv-row]');
  let scope = trap
    ? list.filter((el) => trap.contains(el)) // внутри открытого окна фокус не уходит наружу
    : inRail
      ? list.filter((el) => el.closest('.tv-rail'))
      : list.filter((el) => !el.closest('.tv-rail') || dir === 'left');
  scope = scope.filter((el) => !clipped(el) || el.closest('[data-tv-row]') === curRow);
  let next = pick(cur.getBoundingClientRect(), dir, scope, cur);
  if (!next && !trap && !inRail && dir === 'left') next = document.querySelector<HTMLElement>('.tv-rail .tv-rail-item.on') || document.querySelector<HTMLElement>('.tv-rail [data-tv]');
  if (next && !inRail && next.closest('.tv-rail')) {
    next = document.querySelector<HTMLElement>('.tv-rail .tv-rail-item.on') || next;
  }
  if (!next) return false;
  // Переход в другой ряд — на запомненный в нём элемент
  const fromRow = cur.closest('[data-tv-row]');
  const toRow = next.closest('[data-tv-row]');
  if (toRow && toRow !== fromRow && (dir === 'up' || dir === 'down')) {
    const m = memory.get(toRow) as HTMLElement | undefined;
    if (m && m.isConnected && toRow.contains(m)) next = m;
  }
  return focusEl(next);
}

/** Подключить пульт к странице. onBack вернёт false, если «Назад» обрабатывать нечем:
 *  тогда событие не отменяется, и его забирает тот, кто снаружи (браузер ТВ или приложение — выход). */
export function useRemote(onBack: () => boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && !t.hasAttribute('data-tv');
      const dir = KEYS[e.key];
      if (dir && !typing) {
        e.preventDefault();
        moveFocus(dir);
        return;
      }
      if ((BACK_KEYS.has(e.key) && !(e.key === 'Backspace' && typing)) || BACK_CODES.has(e.keyCode)) {
        if (onBack()) e.preventDefault();
      }
    };
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      const row = el.closest?.('[data-tv-row]');
      if (row) memory.set(row, el);
      if (el.hasAttribute?.('data-tv') && !el.closest('.tv-rail') && !el.closest('[data-tv-trap]')) lastMain = el;
    };
    // Мышь и «волшебный» пульт LG: наведение переносит фокус
    const onOver = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest?.<HTMLElement>('[data-tv]');
      if (el && el !== document.activeElement) el.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('mouseover', onOver);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('mouseover', onOver);
    };
  }, [onBack]);
}

/** Из меню — обратно к содержимому, туда, где был фокус. */
export function leaveRail() {
  if (lastMain?.isConnected) return focusEl(lastMain);
  const main = document.querySelector('.tv-main');
  return main ? focusFirst(main) : false;
}
