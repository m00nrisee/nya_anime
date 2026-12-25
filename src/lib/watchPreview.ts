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

export type EpisodeMarkChange={value:boolean;revision:number};

/** Keep local edits (including deletions after a completion) when a read returns late. */
export function mergeEpisodeMarks(server:readonly [number,boolean][],local:Record<number,boolean>,touched:ReadonlySet<number>):Record<number,boolean>{
 const result:Record<number,boolean>=Object.fromEntries(server);
 for(const ep of touched){if(Object.hasOwn(local,ep))result[ep]=local[ep];else delete result[ep];}
 return result;
}
/** Reapply a manual override only when it was made after an automatic claim. */
export function newerEpisodeMark(change:EpisodeMarkChange|undefined,claimRevision:number):EpisodeMarkChange|undefined{
 return change&&change.revision>claimRevision?change:undefined;
}
/** A delayed response must never acknowledge a newer click. */
export function acknowledgeEpisodeMark(pending:Record<number,EpisodeMarkChange>,ep:number,revision:number):Record<number,EpisodeMarkChange>{
 if(pending[ep]?.revision!==revision)return pending;
 const next={...pending};delete next[ep];return next;
}

/** A new click receives priority over older failed writes. Manual changes are never blocked by a queued automatic claim. */
export function nextEpisodeMarkWrite(pending:Record<number,EpisodeMarkChange>,enabled:boolean,failed:boolean,inFlight:boolean):[number,EpisodeMarkChange]|null{
 if(!enabled||failed||inFlight)return null;
 const first=Object.entries(pending).sort((a,b)=>b[1].revision-a[1].revision)[0];
 return first?[Number(first[0]),first[1]]:null;
}

/** Через сколько повторить сорвавшийся зачёт серии; null — сервер его отклонил, повтор не поможет. */
export function creditRetryDelay(status:number|null,fails:number):number|null{
  return status===400?null:[3000,10000,30000][fails]??60000;
}
