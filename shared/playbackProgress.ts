import { activeSkipSegment, type SkipSegment } from './skipTimes';

/** Независимая от конкретного плеера модель подтверждённого локального просмотра.
 * Позиция перемотки не равна объёму просмотренного видео.
 */
export type PlayedRange = readonly [number, number];
export interface PlaybackSample {
  position: number;
  duration: number;
  played: readonly PlayedRange[];
  ended?: boolean;
}
export interface PlaybackCheckpoint {
  position: number;
  duration: number;
  played: PlayedRange[];
  covered: number;
  complete: boolean;
  tailSkipped?: PlayedRange; // явный переход в последние 20 секунд без ED
  approvedSkips?: PlayedRange[]; // явно пропущенные подтверждённые OP/ED, не фактический просмотр
}

export function normalizePlayed(ranges: readonly PlayedRange[], duration: number): PlayedRange[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const valid: [number, number][] = [];
  for (const [start, end] of ranges) {
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const a = Math.max(0, start), b = Math.min(duration, end);
    if (a < b) valid.push([a,b]);
  }
  valid.sort((a,b) => a[0] - b[0]);
  const result: [number, number][] = [];
  for (const range of valid) {
    const last = result.at(-1);
    if (last && last[1] >= range[0]) last[1] = Math.max(last[1], range[1]);
    else result.push(range);
  }
  return result;
}

/** Объединяем реально проигранные интервалы (HTMLMediaElement.played).
 * Старый checkpoint другой длительности не переносится на новый монтаж.
 */
export function updatePlaybackCheckpoint(previous: PlaybackCheckpoint | null, sample: PlaybackSample): PlaybackCheckpoint | null {
  if (!Number.isFinite(sample.duration) || sample.duration <= 0 || !Number.isFinite(sample.position)) return previous;
  const duration = sample.duration;
  const position = Math.max(0, Math.min(duration, sample.position));
  const old = previous && Math.abs(previous.duration - duration) <= 1 ? previous : null;
  const played = normalizePlayed([...(old?.played ?? []), ...sample.played], duration);
  const covered = played.reduce((sum, [start,end]) => sum + end - start, 0);
  const approvedSkips = normalizePlayed(old?.approvedSkips ?? [], duration);
  const tailSkipped = parseTerminalRange(old?.tailSkipped,duration,position);
  const credited = normalizePlayed([...played, ...approvedSkips,...(tailSkipped?[tailSkipped]:[])], duration).reduce((sum, [start,end]) => sum + end - start, 0);
  const complete = !!old?.complete || (credited / duration >= .9 && (position / duration >= .9 || sample.ended === true));
  return { position, duration, played, covered, complete, ...(tailSkipped?{tailSkipped}:{}), ...(approvedSkips.length ? { approvedSkips } : {}) };
}

/** Досмотренное запускается с начала; неподтверждённая перемотка почти в конец — тоже. */
export function playbackResumePoint(checkpoint: PlaybackCheckpoint | null, duration: number): number {
  if (!checkpoint || checkpoint.complete || !Number.isFinite(duration) || duration <= 0 ||
      Math.abs(checkpoint.duration - duration) > 1 || checkpoint.position >= duration - 1) return 0;
  return Math.max(0, checkpoint.position);
}

/** Только явный клик внутри подтверждённого OP/ED учитывает остаток сегмента.
 * Обычная перемотка и перекрытие с уже просмотренным не дают лишнего зачёта.
 */
export function creditExplicitSkip(previous: PlaybackCheckpoint | null, sample: PlaybackSample, segment: SkipSegment): PlaybackCheckpoint | null {
  const checkpoint = updatePlaybackCheckpoint(previous,sample);
  const active = activeSkipSegment(sample.position,sample.duration,[segment]);
  if (!checkpoint || !active) return checkpoint;
  const approvedSkips = normalizePlayed([...(checkpoint.approvedSkips ?? []),[sample.position,active.end]],sample.duration);
  return updatePlaybackCheckpoint({...checkpoint,approvedSkips},{...sample,position:active.end});
}
export function creditedPlayback(checkpoint: PlaybackCheckpoint): number {
  return normalizePlayed([...checkpoint.played,...(checkpoint.approvedSkips ?? []),...(checkpoint.tailSkipped?[checkpoint.tailSkipped]:[])],checkpoint.duration).reduce((sum,[start,end]) => sum + end-start,0);
}

/** Structural resume validation only; long tails require trusted ending metadata for credit. */
export const NEXT_EPISODE_SECONDS=20;
export function parseTerminalRange(raw:unknown,duration:number,position:number):PlayedRange|undefined{
 if(!Array.isArray(raw)||raw.length!==2||!Number.isFinite(duration)||duration<=0||position!==duration)return;
 const [from,to]=raw;
 if(typeof from!=='number'||!Number.isFinite(from)||from<0||from>=duration||duration-from>NEXT_EPISODE_SECONDS+300||to!==duration)return;
 return [from,to];
}
/** Remaining story time, including any scenes after the ending. Never guess missing timestamps. */
export function remainingStorySeconds(position:number,duration:number,segments:readonly SkipSegment[]=[]):number{
 if(!Number.isFinite(position)||!Number.isFinite(duration)||duration<=0||position<0||position>duration)return Infinity;
 const ending=segments.filter(s=>s.kind==='ed'&&Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.start>=0&&s.end>s.start&&s.end<=duration+.25&&s.end-s.start<=300);
 const ed=ending.length===1?ending[0]:undefined;
 const overlap=ed?Math.max(0,Math.min(ed.end,duration)-Math.max(position,ed.start)):0;
 return Math.max(0,duration-position-overlap);
}
export function validatedTail(raw:unknown,duration:number,position:number,segments:readonly SkipSegment[]=[]):PlayedRange|undefined{
 const tail=parseTerminalRange(raw,duration,position);
 return tail&&remainingStorySeconds(tail[0],duration,segments)<=NEXT_EPISODE_SECONDS?tail:undefined;
}
export function creditFinalSeconds(cp:PlaybackCheckpoint,segments:readonly SkipSegment[]=[]):PlaybackCheckpoint|null{
 const tailSkipped=validatedTail([cp.position,cp.duration],cp.duration,cp.duration,segments);
 if(!tailSkipped)return null;
 return updatePlaybackCheckpoint({...cp,tailSkipped},{position:cp.duration,duration:cp.duration,played:[],ended:true});
}
