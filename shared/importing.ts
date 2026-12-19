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
}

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
