// Настройки интерфейса: оформление, фильтры контента, язык. Хранятся в аккаунте (users.ui_prefs) и в браузере.

export type Theme = 'dark' | 'light' | 'oled' | 'system';
export type Accent = 'coral' | 'violet' | 'blue' | 'teal' | 'amber' | 'pink';
export type Backdrop = 'poster' | 'aurora' | 'plain' | 'sakura' | 'night';
export type FontScale = 'sm' | 'md' | 'lg';
export type Lang = 'ru' | 'en';
export type Radius = 'sharp' | 'soft' | 'round';
export type BtnShape = 'pill' | 'rounded' | 'square';
export type BtnStyle = 'gradient' | 'solid' | 'outline';
export type CardStyle = 'soft' | 'solid' | 'outline' | 'glass';
export type Typeface = 'sans' | 'rounded' | 'serif' | 'mono';

/** Блоки главной: их можно добавлять, убирать и переставлять. Слайдер «Смотрю сейчас» всегда сверху. */
export const HOME_BLOCKS = [
  { id: 'ongoing', label: 'Онгоинги', hint: 'Что выходит сейчас, по популярности' },
  { id: 'schedule', label: 'Расписание', hint: 'Серии сегодня, завтра и послезавтра' },
  { id: 'news', label: 'Новости', hint: 'Свежие публикации: от команды сайта и зрителей' },
  { id: 'planned', label: 'В планах', hint: 'Твой список «В планах»' },
  { id: 'top', label: 'Популярное', hint: 'Самое просматриваемое' },
  { id: 'continue', label: 'Продолжить просмотр', hint: 'Остальные тайтлы из «Смотрю»' },
  { id: 'personal', label: 'Подборки для тебя', hint: 'Рекомендации по твоему списку' },
  { id: 'friends', label: 'Друзья смотрят', hint: 'Что отмечали друзья и что советуют' },
  { id: 'announces', label: 'Анонсы', hint: 'Тайтлы, которые скоро выйдут' },
  { id: 'season', label: 'Сезон: ждём больше всего', hint: 'Голоса «Буду смотреть» этого сезона' },
  { id: 'charweek', label: 'Персонаж недели', hint: 'Лидеры голосования этой недели' },
  { id: 'challenges', label: 'Мои челленджи', hint: 'Прогресс недели и месяца' },
  { id: 'reviews', label: 'Рецензии и статьи', hint: 'Свежие рецензии и статьи зрителей' },
] as const;
export type HomeBlock = (typeof HOME_BLOCKS)[number]['id'];
const HOME_IDS = HOME_BLOCKS.map((b) => b.id) as HomeBlock[];
/** Главная по умолчанию. Остальные блоки добавляются вручную. */
export const DEFAULT_HOME: HomeBlock[] = ['ongoing', 'schedule', 'news', 'planned', 'top'];
/** Как было до версии с добавлением блоков: показывались все восемь в этом порядке. */
const LEGACY_ORDER: HomeBlock[] = ['continue', 'news', 'schedule', 'ongoing', 'planned', 'top', 'personal', 'friends'];
const HEX = /^#[0-9a-f]{6}$/i;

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
  /** Свой цвет акцента (#rrggbb) вместо готового; пусто — готовый. */
  accentHex: string;
  radius: Radius;
  btnShape: BtnShape;
  btnStyle: BtnStyle;
  cards: CardStyle;
  /** Только системные шрифты — ничего не грузится со сторонних сайтов. */
  typeface: Typeface;
  /** Блоки главной по порядку: только те, что показываются. */
  home: HomeBlock[];
  /** Трекер: «+1» перепрыгивает известные филлеры (они засчитываются как пропущенные). */
  skipFillers: boolean;
  /** Ночной лимит серий (23:00–05:00), 0 — выключен. */
  nightLimit: number;
}
export const NIGHT_LIMITS = [0, 1, 2, 3, 4, 5, 6, 8, 10] as const;

export const DEFAULT_UI: UiPrefs = {
  theme: 'dark', accent: 'coral', backdrop: 'poster', font: 'md', compact: false, reduceMotion: false,
  holiday: true, profanity: true, hideExtras: false, hideComments: false, hideRatings: false, lang: 'ru',
  accentHex: '', radius: 'soft', btnShape: 'pill', btnStyle: 'gradient', cards: 'soft', typeface: 'sans', home: [...DEFAULT_HOME], skipFillers: false, nightLimit: 0,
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
const blocks = (v: unknown): HomeBlock[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is HomeBlock => HOME_IDS.includes(x)))] : []);
/** Блоки главной. Старые настройки (homeOrder + homeHidden) переносятся, только если человек их менял;
 *  иначе — новая главная по умолчанию. */
export function readHome(v: any): HomeBlock[] {
  if (Array.isArray(v.home)) return blocks(v.home);
  const order = blocks(v.homeOrder), hidden = blocks(v.homeHidden);
  const full = [...order, ...LEGACY_ORDER.filter((x) => !order.includes(x))];
  const changed = hidden.length > 0 || (order.length > 0 && full.join() !== LEGACY_ORDER.join());
  return changed ? full.filter((x) => !hidden.includes(x)) : [...DEFAULT_HOME];
}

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
    accentHex: typeof v.accentHex === 'string' && HEX.test(v.accentHex) ? v.accentHex.toLowerCase() : '',
    radius: pick(v.radius, ['sharp', 'soft', 'round'] as const, DEFAULT_UI.radius),
    btnShape: pick(v.btnShape, ['pill', 'rounded', 'square'] as const, DEFAULT_UI.btnShape),
    btnStyle: pick(v.btnStyle, ['gradient', 'solid', 'outline'] as const, DEFAULT_UI.btnStyle),
    cards: pick(v.cards, ['soft', 'solid', 'outline', 'glass'] as const, DEFAULT_UI.cards),
    typeface: pick(v.typeface, ['sans', 'rounded', 'serif', 'mono'] as const, DEFAULT_UI.typeface),
    home: readHome(v),
    skipFillers: bool(v.skipFillers, DEFAULT_UI.skipFillers),
    nightLimit: (NIGHT_LIMITS as readonly number[]).includes(v.nightLimit) ? v.nightLimit : DEFAULT_UI.nightLimit,
  };
}

/** Дизайн — часть настроек, которой можно делиться с другими. */
export type DesignData = Pick<UiPrefs, 'theme' | 'accent' | 'backdrop' | 'font' | 'compact' | 'accentHex' | 'radius' | 'btnShape' | 'btnStyle' | 'cards' | 'typeface'>;
export const designOf = (p: UiPrefs): DesignData => ({
  theme: p.theme, accent: p.accent, backdrop: p.backdrop, font: p.font, compact: p.compact,
  accentHex: p.accentHex, radius: p.radius, btnShape: p.btnShape, btnStyle: p.btnStyle, cards: p.cards, typeface: p.typeface,
});
/** Основной цвет акцента с учётом своего цвета. */
export const accentMain = (p: Pick<UiPrefs, 'accent' | 'accentHex'>) => p.accentHex || ACCENTS[p.accent].main;
export function readDesign(raw: unknown): DesignData | null {
  let v: any = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return null; } }
  if (!v || typeof v !== 'object') return null;
  return designOf(readUiPrefs(v));
}
