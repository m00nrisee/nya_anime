// Общие типы API для BACKEND-002…005. Контракт: docs/API_CONTRACTS.md в ветке dev-sync.
// Все даты в запросах и ответах — календарные дни по Ташкенту (UTC+5), как в /api/stats и wrapped.
import type { AnimeCard } from './types';

// ---------- BACKEND-002: история и статистика ----------

/** Одна зачтённая серия из истории. Старые импортированные записи трекера сюда не попадают: история не выдумывается. */
export interface HistoryItem {
  id: number;                 // стабильный id строки истории
  animeId: number;
  episode: number;
  minutes: number;            // номинальная длительность серии (из каталога)
  at: number;                 // unix-время зачёта, секунды
  day: string;                // YYYY-MM-DD по Ташкенту
  fillerSkipped: boolean;     // известный филлер, явно пропущенный пользователем; считается просмотренным
  title: string | null;       // из трекера; null, если тайтл уже удалён из трекера
  url: string | null;
  poster: string | null;
}
export interface HistoryPage { items: HistoryItem[]; nextCursor: string | null }
export type HistoryOrder = 'desc' | 'asc';

export type StatsBucket = 'day' | 'week' | 'month';
/**
 * full — весь период после начала истории; partial — период начинается раньше первой записи истории;
 * none — истории за период быть не может (период целиком до первой записи или история пуста).
 * При none числовые поля = null («нет данных»), а не 0.
 */
export type StatsCoverage = 'full' | 'partial' | 'none';
export interface StatsPoint {
  key: string;                // day: YYYY-MM-DD; week: YYYY-MM-DD (понедельник); month: YYYY-MM
  episodes: number | null;    // null — интервал целиком до начала истории
  minutes: number | null;
}
export interface PeriodStats {
  from: string;               // YYYY-MM-DD включительно
  to: string;                 // YYYY-MM-DD включительно
  bucket: StatsBucket;
  coverage: StatsCoverage;
  historySince: string | null; // день первой записи истории пользователя
  episodes: number | null;     // уникальные серии (повторный зачёт той же серии не удваивается)
  minutes: number | null;
  titles: number | null;
  completed: number | null;    // тайтлы, завершённые в периоде (по completed_at трекера)
  skippedFillers: number | null; // из episodes: явно пропущенные филлеры (входят и в episodes, и в minutes)
  activeDays: number | null;
  series: StatsPoint[];
  genres: { name: string; count: number }[];
}

/** POST /api/entries/:id/skip-fillers */
export interface SkipFillersRequest { episodes: number[] }
export interface SkipFillersResult { skipped: number[]; episode: number }

// ---------- BACKEND-003: коллекции ----------

export const COLLECTION_LIMIT = 50;
export const COLLECTION_ITEM_LIMIT = 500;
export interface CollectionSummary {
  id: number;
  name: string;
  note: string;
  count: number;
  posters: string[];          // до 4 первых постеров по порядку
  /** Видна в публичном профиле. */
  isPublic?: boolean;
  createdAt: number;
  updatedAt: number;
}
export interface CollectionItem {
  animeId: number;
  title: string;
  url: string;
  poster: string | null;
  position: number;           // 0..n-1
  addedAt: number;
}
export interface Collection extends Omit<CollectionSummary, 'posters'> { items: CollectionItem[]; owner?: { handle: string; displayName: string; avatar: string | null } | null }

// ---------- BACKEND-004: рекомендации ----------

export type RecommendationSignal = 'genres' | 'community' | 'rating';
export interface PlatformRecommendation {
  anime: AnimeCard;
  reason: string;
  signals: RecommendationSignal[];
}
export interface PlatformRecommendations {
  items: PlatformRecommendation[];
  personalized: boolean;
  community: boolean;         // хотя бы одна рекомендация основана на агрегатах согласившихся пользователей
}

// ---------- BACKEND-005: уведомления ----------

export type NotifyMode = 'instant' | 'daily';
export interface NotificationSettings {
  telegramLinked: boolean;
  episodes: boolean;          // = User.notifyEpisodes
  reports: boolean;           // = User.notifyReports
  mode: NotifyMode;           // instant — сразу; daily — одна сводка в dailyHour
  dailyHour: number;          // 0..23 по Ташкенту
  mutedTitles: number;        // тайтлов в трекере с выключенными уведомлениями (entries.notify = 0)
  pending: number;            // серий ждут отправки (для daily)
}
export type NotificationSettingsPatch = Partial<Pick<NotificationSettings, 'episodes' | 'reports' | 'mode' | 'dailyHour'>>;
