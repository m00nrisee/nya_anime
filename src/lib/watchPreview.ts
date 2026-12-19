import type {PlaybackCatalog} from '../../shared/playback';
import type { AnimeCard } from '../../shared/types';

export interface WatchProgress {
  episode: number;
  pos: number;
  dur: number;
  updatedAt: number;
}

/** Берём только уже вышедшие серии, не считаем будущие доступными. */
export function airedEpisodes(anime: Pick<AnimeCard, 'episodes' | 'statusAlias' | 'kindAlias'>): number {
  const safe = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : 0;
  if (anime.statusAlias === 'announcement') return 0;
  const total = safe(anime.episodes?.count);
  const aired = safe(anime.episodes?.aired);
  const available = aired || (anime.statusAlias === 'released' ? total || (anime.kindAlias === 'movie' ? 1 : 0) : 0);
  return Math.min(available, total || available, 100000);
}

export function chooseEpisode(count: number, watched: number, progress: WatchProgress[], requested?: string | null): number | null {
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  const explicit = requested && /^\d+$/.test(requested) ? Number(requested) : 0;
  if (Number.isSafeInteger(explicit) && explicit >= 1 && explicit <= count) return explicit;
  const done = Number.isSafeInteger(watched) ? Math.max(0, Math.min(watched, count)) : 0;
  const resume = progress.filter(p => Number.isSafeInteger(p.episode) && p.episode > done && p.episode <= count &&
    Number.isFinite(p.pos) && Number.isFinite(p.dur) && p.pos > 30 && p.pos < p.dur * .9)
    .sort((a,b) => b.updatedAt - a.updatedAt)[0];
  return resume?.episode ?? Math.min(done + 1, count);
}

export function episodeWindow(count: number, current: number | null, size = 60): { start: number; end: number } {
  if (!Number.isSafeInteger(count) || count <= 0 || !Number.isSafeInteger(size) || size <= 0) return { start: 0, end: 0 };
  const selected = Math.max(1, Math.min(count, current ?? 1));
  const start = Math.floor((selected - 1) / size) * size + 1;
  return { start, end: Math.min(count, start + size - 1) };
}

/** Union of contiguous tracker position and individually credited episodes. */
export function countCreditedEpisodes(count:number,contiguous:number,episodes:Iterable<number>):number {
 if(!Number.isSafeInteger(count)||count<=0)return 0;
 const base=Number.isSafeInteger(contiguous)?Math.max(0,Math.min(count,contiguous)):0;
 return base+new Set([...episodes].filter(ep=>Number.isSafeInteger(ep)&&ep>base&&ep<=count)).size;
}

/** Automatically opens a valid source for the requested episode; never changes episode. */
export function selectPreviewTrack(catalog:PlaybackCatalog,episode:number,preferred?:string):string|null{
 if(catalog.state!=='available')return null;
 const tracks=catalog.episodes.find(ep=>ep.number===episode)?.tracks??[];
 return tracks.find(t=>t.id===preferred)?.id??tracks[0]?.id??null;
}
