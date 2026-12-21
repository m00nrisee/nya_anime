// Импорт с Shikimori и MyAnimeList, журнал изменений списков.
import type { Status } from './types';

/** Запись чужого списка в общем формате. externalId — MAL ID (на Shikimori он тот же). */
export interface RemoteItem {
  externalId: number;
  title: string;
  titleRu: string | null;
  status: Status;
  episode: number;
  score: number | null;
  total: number | null;
  /** Yummy Anime: id тайтла совпадает с каталогом Nya — сопоставлять не нужно. */
  animeId?: number;
  /** Отмечен избранным на сайте-источнике. */
  favorite?: boolean;
}

/** Сводка активности Yummy Anime (до 180 дней), которую можно перенести в календарь профиля. */
export interface YummyActivitySummary { days: number; episodes: number; minutes: number }

export type JournalAction = 'add' | 'status' | 'episode' | 'score' | 'favorite' | 'remove' | 'restore' | 'import' | 'clear';
export interface JournalItem {
  id: number;
  at: number;
  action: JournalAction;
  anime: { id: number; url: string | null; title: string; poster: string | null };
  before: any;
  after: any;
  /** Удалённую запись можно вернуть, если тайтла ещё нет в трекере. */
  restorable: boolean;
}
