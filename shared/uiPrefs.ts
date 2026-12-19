// Настройки интерфейса: оформление, фильтры контента, язык. Хранятся в аккаунте (users.ui_prefs) и в браузере.

export type Theme = 'dark' | 'light' | 'oled' | 'system';
export type Accent = 'coral' | 'violet' | 'blue' | 'teal' | 'amber' | 'pink';
export type Backdrop = 'poster' | 'aurora' | 'plain' | 'sakura' | 'night';
export type FontScale = 'sm' | 'md' | 'lg';
export type Lang = 'ru' | 'en';

export interface UiPrefs {
  theme: Theme;
  accent: Accent;
  backdrop: Backdrop;
  font: FontScale;
  /** Плотнее карточки и отступы. */
  compact: boolean;
  /** Без анимаций. */
  reduceMotion: boolean;
  /** Праздничное оформление (снег зимой). */
  holiday: boolean;
  /** Скрывать нецензурные слова в комментариях, сообщениях и новостях. */
  profanity: boolean;
  /** Не показывать OVA, ONA и спешлы в каталоге и подборках. */
  hideExtras: boolean;
  /** Не показывать блоки обсуждений на страницах тайтлов. */
  hideComments: boolean;
  /** Не показывать рейтинги MAL и Shikimori. */
  hideRatings: boolean;
  lang: Lang;
}

export const DEFAULT_UI: UiPrefs = {
  theme: 'dark', accent: 'coral', backdrop: 'poster', font: 'md', compact: false, reduceMotion: false,
  holiday: true, profanity: true, hideExtras: false, hideComments: false, hideRatings: false, lang: 'ru',
};

export const ACCENTS: Record<Accent, { label: string; main: string; soft: string; pale: string }> = {
  coral: { label: 'Коралл', main: '#ff5a6e', soft: '#ff8a98', pale: '#ffd3da' },
  violet: { label: 'Фиалка', main: '#9c73ff', soft: '#b89bff', pale: '#e3d8ff' },
  blue: { label: 'Небо', main: '#4c8dff', soft: '#7fb0ff', pale: '#d6e6ff' },
  teal: { label: 'Мята', main: '#17b890', soft: '#4fd6b0', pale: '#c9f3e6' },
  amber: { label: 'Янтарь', main: '#f0a020', soft: '#f6c063', pale: '#fde7bd' },
  pink: { label: 'Сакура', main: '#ec4f9a', soft: '#f582ba', pale: '#fcd6ea' },
};

const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

/** Мягкое чтение: неизвестные значения заменяются стандартными. */
export function readUiPrefs(raw: unknown): UiPrefs {
  let v: any = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { v = null; } }
  v = v && typeof v === 'object' ? v : {};
  return {
    theme: pick(v.theme, ['dark', 'light', 'oled', 'system'] as const, DEFAULT_UI.theme),
    accent: pick(v.accent, Object.keys(ACCENTS) as Accent[], DEFAULT_UI.accent),
    backdrop: pick(v.backdrop, ['poster', 'aurora', 'plain', 'sakura', 'night'] as const, DEFAULT_UI.backdrop),
    font: pick(v.font, ['sm', 'md', 'lg'] as const, DEFAULT_UI.font),
    compact: bool(v.compact, DEFAULT_UI.compact),
    reduceMotion: bool(v.reduceMotion, DEFAULT_UI.reduceMotion),
    holiday: bool(v.holiday, DEFAULT_UI.holiday),
    profanity: bool(v.profanity, DEFAULT_UI.profanity),
    hideExtras: bool(v.hideExtras, DEFAULT_UI.hideExtras),
    hideComments: bool(v.hideComments, DEFAULT_UI.hideComments),
    hideRatings: bool(v.hideRatings, DEFAULT_UI.hideRatings),
    lang: pick(v.lang, ['ru', 'en'] as const, DEFAULT_UI.lang),
  };
}

/** Дизайн — часть настроек, которой можно делиться с другими. */
export type DesignData = Pick<UiPrefs, 'theme' | 'accent' | 'backdrop' | 'font' | 'compact'>;
export const designOf = (p: UiPrefs): DesignData => ({ theme: p.theme, accent: p.accent, backdrop: p.backdrop, font: p.font, compact: p.compact });
export function readDesign(raw: unknown): DesignData | null {
  let v: any = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return null; } }
  if (!v || typeof v !== 'object') return null;
  return designOf(readUiPrefs(v));
}
