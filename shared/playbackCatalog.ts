import type { PlaybackCatalog, PlaybackEpisode, PlaybackTrack } from './playback';

export type AvailableCatalog = Extract<PlaybackCatalog, { state: 'available' }>;
export interface PlaybackSelection { episode: number; trackId: string }

const positiveInt = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const trackKinds = new Set<PlaybackTrack['kind']>(['dub', 'sub', 'original']);

/** Проверяется уже нормализованный каталог; никакого поиска по названию или URL.
 * Публичный объект собирается заново, дополнительные поля (токены, ссылки) не копируются.
 */
export function validatePlaybackCatalog(input: unknown, animeId: number, aired: number): AvailableCatalog | null {
  if (!positiveInt(animeId) || !positiveInt(aired) || aired > 100000 ||
      !record(input) || input.state !== 'available' || input.animeId !== animeId || !Array.isArray(input.episodes) ||
      input.episodes.length === 0 || input.episodes.length > aired) return null;
  const episodes: PlaybackEpisode[] = [];
  const seen = new Set<number>();
  for (const ep of input.episodes) {
    if (!record(ep) || !positiveInt(ep.number) || ep.number > aired || seen.has(ep.number) ||
        !Array.isArray(ep.tracks) || ep.tracks.length === 0 || ep.tracks.length > 100) return null;
    seen.add(ep.number);
    const tracks: PlaybackTrack[] = [];
    const ids = new Set<string>();
    for (const tr of ep.tracks) {
      if (!record(tr) || typeof tr.id !== 'string' || !/^[A-Za-z0-9_.:-]{1,100}$/.test(tr.id) || ids.has(tr.id) ||
          typeof tr.label !== 'string' || !tr.label.trim() || tr.label.length > 120 ||
          typeof tr.kind !== 'string' || !trackKinds.has(tr.kind as PlaybackTrack['kind'])) return null;
      ids.add(tr.id);
      tracks.push({ id: tr.id, label: tr.label.trim(), kind: tr.kind as PlaybackTrack['kind'] });
    }
    episodes.push({ number: ep.number, tracks });
  }
  episodes.sort((a,b) => a.number - b.number);
  return { state: 'available', animeId, episodes };
}

/** Не подменяет запрошенную серию другой. Если озвучка недоступна,
 * возвращает null для её явного выбора пользователем.
 */
export function resolvePlaybackSelection(catalog: AvailableCatalog, episode: number, trackId?: string): PlaybackSelection | null {
  const ep = catalog.episodes.find(item => item.number === episode);
  if (!ep) return null;
  const track = trackId === undefined ? ep.tracks[0] : ep.tracks.find(item => item.id === trackId);
  return track ? { episode, trackId: track.id } : null;
}

/** Предпочтение относится к ID тайтла и стабильному ID озвучки.
 * Не выбираем другую озвучку за пользователя, если сохранённая недоступна.
 */
export interface TrackPreference { animeId: number; trackId: string }
export function restoreTrackPreference(catalog: AvailableCatalog, episode: number, preference?: TrackPreference): PlaybackSelection | null {
  return resolvePlaybackSelection(catalog,episode,preference?.animeId === catalog.animeId ? preference.trackId : undefined);
}
