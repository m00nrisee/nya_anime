// Мини-профиль: компактная карточка, которая появляется при наведении на человека.
// Владелец выбирает до трёх чисел, до трёх значков, показывать ли «о себе» и что смотрит сейчас, и цвет карточки.
import type { AchievementId, Tier } from './achievements';
import { ACHIEVEMENTS } from './achievements';

export type CardStat = 'completed' | 'episodes' | 'hours' | 'level' | 'friends' | 'comments' | 'streak' | 'rated';
export const CARD_STATS: { id: CardStat; label: string }[] = [
  { id: 'completed', label: 'Просмотрено' },
  { id: 'hours', label: 'Часов' },
  { id: 'episodes', label: 'Серий' },
  { id: 'level', label: 'Уровень' },
  { id: 'friends', label: 'Друзей' },
  { id: 'comments', label: 'Комментариев' },
  { id: 'streak', label: 'Дней подряд' },
  { id: 'rated', label: 'Оценок' },
];
export const CARD_MAX = 3;
/** Цвета карточки: подсветка рамки и акцентов. null — цвет сайта. */
export const CARD_ACCENTS = ['#ff6b9a', '#ff9f5a', '#ffd166', '#5ee0a0', '#4cc9f0', '#7c8cff', '#b07cff', '#e5e7eb'] as const;

export interface CardPrefs {
  stats: CardStat[];
  /** Пусто — три лучших значка сами. */
  badges: AchievementId[];
  bio: boolean;
  watching: boolean;
  accent: string | null;
}
export const CARD_DEFAULT: CardPrefs = { stats: ['completed', 'hours', 'level'], badges: [], bio: true, watching: true, accent: null };

const STAT_IDS = new Set(CARD_STATS.map((s) => s.id));
const BADGE_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));

/** Разбор настроек из базы или запроса: всё лишнее отбрасывается. */
export function readCard(raw: unknown): CardPrefs {
  let v: unknown = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { v = null; } }
  if (!v || typeof v !== 'object') return { ...CARD_DEFAULT, stats: [...CARD_DEFAULT.stats] };
  const r = v as Record<string, unknown>;
  const uniq = <T extends string>(a: unknown, ok: Set<string>) => (Array.isArray(a) ? [...new Set(a.filter((x): x is T => typeof x === 'string' && ok.has(x)))].slice(0, CARD_MAX) : null);
  return {
    stats: uniq<CardStat>(r.stats, STAT_IDS) ?? [...CARD_DEFAULT.stats],
    badges: uniq<AchievementId>(r.badges, BADGE_IDS) ?? [],
    bio: typeof r.bio === 'boolean' ? r.bio : CARD_DEFAULT.bio,
    watching: typeof r.watching === 'boolean' ? r.watching : CARD_DEFAULT.watching,
    accent: typeof r.accent === 'string' && (CARD_ACCENTS as readonly string[]).includes(r.accent) ? r.accent : null,
  };
}

export interface ProfileCard {
  handle: string;
  displayName: string;
  avatar: string | null;
  banner: string | null;
  badge: 'owner' | null;
  bio: string | null;
  accent: string | null;
  online: { online: boolean; lastSeen: number | null } | null;
  level: { level: number; title: string } | null;
  stats: { id: CardStat; label: string; value: number }[];
  badges: { id: AchievementId; title: string; tier: Tier }[];
  watching: { title: string; url: string; poster: string | null; episode: number; total: number | null } | null;
  viewer: { own: boolean; mutual: boolean; following: boolean; incoming: boolean };
  /** Только для владельца: все числа и открытые значки — для предпросмотра в настройках. */
  options?: { values: Record<CardStat, number>; badges: { id: AchievementId; title: string; tier: Tier }[]; bio: string | null; showStats: boolean; watching: ProfileCard['watching'] };
}
