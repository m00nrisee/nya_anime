// Настройки интерфейса в браузере: читаются сразу (до входа), применяются к документу,
// у вошедшего синхронизируются с аккаунтом.
import { useSyncExternalStore } from 'react';
import { ACCENTS, DEFAULT_UI, readUiPrefs, type UiPrefs } from '../../shared/uiPrefs';
import { api } from './api';

const KEY = 'nya.ui';
let prefs: UiPrefs = (() => { try { return readUiPrefs(localStorage.getItem(KEY)); } catch { return DEFAULT_UI; } })();
const subs = new Set<() => void>();
let synced = false;

export const currentPrefs = () => prefs;

/** Применить к документу: тема, цвет, размер шрифта, плотность, анимации. */
export function applyPrefs(p: UiPrefs = prefs) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const dark = p.theme === 'system' ? !window.matchMedia?.('(prefers-color-scheme: light)').matches : p.theme !== 'light';
  root.dataset.theme = p.theme === 'oled' ? 'oled' : dark ? 'dark' : 'light';
  root.dataset.backdrop = p.backdrop;
  root.dataset.font = p.font;
  root.dataset.compact = p.compact ? '1' : '0';
  root.dataset.motion = p.reduceMotion ? 'reduce' : 'full';
  root.dataset.ratings = p.hideRatings ? 'hidden' : 'shown';
  root.lang = p.lang;
  root.dataset.radius = p.radius;
  root.dataset.btn = p.btnShape;
  root.dataset.btnstyle = p.btnStyle;
  root.dataset.cards = p.cards;
  root.dataset.typeface = p.typeface;
  // Свой цвет уже проверен как #rrggbb, оттенки считаем от него
  const a = p.accentHex ? { main: p.accentHex, soft: `color-mix(in srgb, ${p.accentHex} 68%, #fff)`, pale: `color-mix(in srgb, ${p.accentHex} 28%, #fff)` } : ACCENTS[p.accent];
  root.style.setProperty('--accent', a.main);
  root.style.setProperty('--on-accent', onAccent(a.main));
  // На светлом фоне светлые оттенки акцента нечитаемы — берём тёмные
  const light = root.dataset.theme === 'light';
  root.style.setProperty('--accent-soft', light ? `color-mix(in srgb, ${a.main} 74%, #000)` : a.soft);
  root.style.setProperty('--accent-pale', light ? `color-mix(in srgb, ${a.main} 62%, #000)` : a.pale);
  root.style.setProperty('--accent-bg', a.main + (light ? '1f' : '26'));
  root.style.colorScheme = root.dataset.theme === 'light' ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', root.dataset.theme === 'light' ? '#f6f3fb' : root.dataset.theme === 'oled' ? '#000000' : '#17141f');
}

/** Цвет текста на акценте: белый или почти чёрный — тот, у которого контраст выше. */
export function onAccent(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Яркость #1b0c12 — около 0,0046
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.0546 ? '#fff' : '#1b0c12';
}

function emit() {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* приватный режим */ }
  applyPrefs();
  for (const f of subs) f();
}

/** Изменить настройки; у вошедшего — сохранить в аккаунт. */
export function setPrefs(patch: Partial<UiPrefs>, save = true) {
  prefs = readUiPrefs({ ...prefs, ...patch });
  emit();
  if (save && synced) void api.put('/api/me', { uiPrefs: prefs }).catch(() => {});
}

/** При входе: настройки аккаунта важнее локальных; у нового аккаунта — сохраняем локальные. */
export function adoptAccountPrefs(raw: unknown | null) {
  synced = raw !== null;
  if (raw === null) return;
  const fromAccount = readUiPrefs(raw);
  const empty = !raw || (typeof raw === 'object' && !Object.keys(raw as object).length);
  if (empty) { void api.put('/api/me', { uiPrefs: prefs }).catch(() => {}); return; }
  prefs = fromAccount;
  emit();
}

export function usePrefs(): UiPrefs {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => prefs, () => prefs);
}

// Системная тема может смениться, пока сайт открыт
if (typeof window !== 'undefined') {
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => prefs.theme === 'system' && applyPrefs());
  applyPrefs();
}

/** Текущие настройки вне React-компонентов. */
export const getPrefs = (): UiPrefs => prefs;
