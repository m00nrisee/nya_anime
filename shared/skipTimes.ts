export type SkipSegmentKind = 'op' | 'ed';
export interface SkipSegment { kind: SkipSegmentKind; start: number; end: number }
export type SkipTimesResult = {
  state: 'available' | 'not_found' | 'unavailable' | 'disabled';
  duration: number;
  segments: SkipSegment[];
  /** Источник не ответил, данных может быть больше — стоит спросить ещё раз. */
  retry?: true;
};
const record = (v: unknown): v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const validVideoDuration = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 5 && v <= 21600;

/** Проверяем таймкоды именно для данной версии по длительности.
 * Не угадываем смещение и не принимаем mixed-op/mixed-ed или неизвестную длительность.
 */
export function parseAniSkip(input: unknown, duration: number): SkipSegment[] {
  if (!validVideoDuration(duration) || !record(input) || input.found !== true || !Array.isArray(input.results)) return [];
  const accepted = new Map<SkipSegmentKind, SkipSegment>();
  const conflicting = new Set<SkipSegmentKind>();
  for (const row of input.results) {
    if (!record(row) || (row.skipType !== 'op' && row.skipType !== 'ed') || !validVideoDuration(row.episodeLength) ||
        Math.abs(row.episodeLength - duration) > 1.5 || !record(row.interval)) continue;
    const {startTime:start, endTime:end} = row.interval;
    if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end) ||
        start < 0 || end <= start || end > duration + 0.25 || end - start > 300) continue;
    const boundedEnd = Math.min(duration,end);
    if (boundedEnd - start < 2) continue;
    const kind = row.skipType;
    const existing = accepted.get(kind);
    if (existing && (Math.abs(existing.start-start) > 0.25 || Math.abs(existing.end-boundedEnd) > 0.25)) conflicting.add(kind);
    else if (!existing) accepted.set(kind,{kind,start,end:boundedEnd});
  }
  for (const kind of conflicting) accepted.delete(kind);
  const result = [...accepted.values()].sort((a,b) => a.start-b.start);
  // OP и ED не должны накладываться в одной версии.
  if (result.length === 2 && (result[0].kind !== 'op' || result[0].end > result[1].start)) return [];
  return result;
}

/** AniSkip sometimes records a cut ending at the credits (no after-credits scene).
 * Keep the exact opening as evidence of the full cut. Accept only a unique, terminal
 * ending from a shorter recording of the same episode; never jump to the full video's end. */
export function fillMissingEnding(input:unknown,duration:number,exact:readonly SkipSegment[]):SkipSegment[]{
  if(exact.length!==1||exact[0].kind!=='op'||!validVideoDuration(duration)||!record(input)||input.found!==true||!Array.isArray(input.results))return [...exact];
  const op=exact[0],candidates:SkipSegment[]=[];
  for(const row of input.results){
    if(!record(row)||row.skipType!=='ed'||!validVideoDuration(row.episodeLength)||!record(row.interval))continue;
    const length=row.episodeLength,delta=duration-length;
    const {startTime:start,endTime:end}=row.interval;
    // Up to a minute of extra post-credit material, no shifted timestamps.
    if(delta<=1.5||delta>60||typeof start!=='number'||typeof end!=='number'||!Number.isFinite(start)||!Number.isFinite(end)||
      Math.abs(end-length)>1||start<duration*.8||start<op.end||end>duration||end-start<2||end-start>180)continue;
    candidates.push({kind:'ed',start,end});
  }
  if(!candidates.length)return [...exact];
  const first=candidates[0];
  if(candidates.some(s=>Math.abs(s.start-first.start)>.25||Math.abs(s.end-first.end)>.25))return [...exact];
  return [op,first];
}

/** Версии одной серии часто различаются заставкой студии на несколько секунд. Если точной записи нет,
 * берём ближайшую по длине и сужаем на разницу: где бы ни стояла заставка, остаток лежит внутри сегмента,
 * поэтому пропуск по нему не съедает саму серию. */
export function fillApproximate(input:unknown,duration:number,known:readonly SkipSegment[]):SkipSegment[]{
  const out=[...known];
  if(!validVideoDuration(duration)||!record(input)||input.found!==true||!Array.isArray(input.results))return out;
  for(const kind of ['op','ed'] as const){
    if(out.some(s=>s.kind===kind))continue;
    let best:{delta:number;start:number;end:number}|null=null;
    for(const row of input.results){
      if(!record(row)||row.skipType!==kind||!validVideoDuration(row.episodeLength)||!record(row.interval))continue;
      const {startTime:start,endTime:end}=row.interval,longer=duration-row.episodeLength,delta=Math.abs(longer);
      if(delta>12||typeof start!=='number'||typeof end!=='number'||!Number.isFinite(start)||!Number.isFinite(end)||
        start<0||end-start<40||end-start>200||start>=duration-40||(kind==='op'?start>duration*.4:start<duration*.6))continue;
      if(!best||delta<best.delta)best={delta,start:start+Math.max(0,longer),end:Math.min(end-Math.max(0,-longer),duration)};
    }
    if(best&&!out.some(s=>s.start<best!.end&&s.end>best!.start))out.push({kind,start:best.start,end:best.end});
  }
  return out.sort((a,b)=>a.start-b.start);
}

/** Кнопка существует только внутри сегмента и не перематывает назад. */
export function activeSkipSegment(position: number, duration: number, segments: readonly SkipSegment[]): SkipSegment | null {
  if (!validVideoDuration(duration) || !Number.isFinite(position) || position < 0 || position >= duration) return null;
  const segment = segments.find(s => (s.kind === 'op' || s.kind === 'ed') && Number.isFinite(s.start) && Number.isFinite(s.end) &&
    s.start >= 0 && s.start < s.end && s.end <= duration + .25 && s.end - s.start <= 300 && position >= s.start && position < Math.min(s.end,duration));
  return segment ? {...segment,end:Math.min(segment.end,duration)} : null;
}
