/** Договор между страницей просмотра и сервером, независимо от конкретного провайдера.
 * URL воспроизведения и секреты не входят в публичный каталог.
 */
export interface PlaybackTrack {
  id: string;
  label: string;
  kind: 'dub' | 'sub' | 'original';
}

export interface PlaybackEpisode {
  number: number;
  tracks: PlaybackTrack[];
}

export type PlaybackCatalog =
  | { state: 'disabled'; reason: 'provider_not_configured' }
  | { state: 'unavailable'; reason: 'title_not_available' | 'provider_unavailable' }
  | { state: 'available'; animeId: number; episodes: PlaybackEpisode[] };

/** Публичное состояние интеграции без токенов, URL и персональных данных. */
export type PlaybackStatus =
  | { state: 'disabled'; reason: 'provider_not_configured' }
  | { state: 'available' };

export interface EpisodeDetails { number:number; title?:string; thumbnail?:string }

/** Visible episode metadata window; Jikan pages are independently 100 items. */
export const EPISODE_DETAILS_PAGE_SIZE = 20;
