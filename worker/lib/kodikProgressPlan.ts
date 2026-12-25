import {validatedTail,normalizePlayed,type PlayedRange} from '../../shared/playbackProgress';
import {validVideoDuration,type SkipSegment} from '../../shared/skipTimes';
import type {WatchMarker,SkipKind} from '../../shared/watchNavigation';

/** Dry-run planner only. The caller must resolve title, account, source permissions,
 * episode bounds, guide and skip timestamps server-side. Browser events are user
 * self-report, not cryptographic proof of watching. Never use results for rewards.
 * No DB mutation or provider calls. */
type LoggedKind='played'|SkipKind;
/** 'mark' — отмечено глазом: настоящий просмотр такую запись заменяет. */
export type KodikLoggedKind=LoggedKind|'mark';
export interface KodikProgressContext {
 aired:number;
 contiguous:number;
 existing:ReadonlyMap<number,KodikLoggedKind>;
 markers:readonly WatchMarker[];
 /** Authoritative nominal duration in seconds, or unknown. */
 nominalSeconds:number|null;
 /** Server-resolved timecodes for the same episode and duration, not client data. */
 skipTimes:ReadonlyMap<number,{duration:number;segments:readonly SkipSegment[]}>;
}
export interface KodikCreditRow {episode:number;kind:LoggedKind;seconds:number|null;action:'insert'|'replace_skip'}
export type KodikProgressPlan={state:'ready';rows:KodikCreditRow[];contiguous:number;pending:number[]}|{state:'invalid';reason:'context'|'claim'};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const ep=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1&&v<=100000;
const seconds=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
function parseRanges(value:unknown,duration:number):PlayedRange[]|null{
 if(!Array.isArray(value)||value.length>256)return null;
 const ranges:PlayedRange[]=[];
 for(const r of value){
  if(!Array.isArray(r)||r.length!==2||!seconds(r[0])||!seconds(r[1])||r[0]<0||r[1]>duration||r[0]>=r[1])return null;
  ranges.push([r[0],r[1]]);
 }
 return normalizePlayed(ranges,duration);
}
function knownMarkers(markers:readonly WatchMarker[]){
 const map=new Map<number,SkipKind>(),conflict=new Set<number>();
 for(const m of markers){
  if(!ep(m.ep))continue;
  if(m.kind!=='filler'&&m.kind!=='recap'){conflict.add(m.ep);continue;}
  if(map.has(m.ep)&&map.get(m.ep)!==m.kind)conflict.add(m.ep);
  else map.set(m.ep,m.kind);
 }
 for(const n of conflict)map.delete(n);
 return map;
}
function playedClaim(c:Record<string,unknown>,ctx:KodikProgressContext,episode:number):number|null{
 const duration=c.duration;
 if(!validVideoDuration(duration)||c.ended!==true||!seconds(c.position)||c.position<0||c.position>duration||c.position<Math.max(0,duration-3))return null;
 const played=parseRanges(c.played,duration),skips=parseRanges(c.approvedSkips??[],duration);
 if(!played||!skips)return null;
 if(skips.length){
  const actual=ctx.skipTimes.get(episode);
  if(!actual||!validVideoDuration(actual.duration)||Math.abs(actual.duration-duration)>.25)return null;
  // Each claimed range must belong entirely to one known OP/ED segment.
  for(const [from,to] of skips){
   if(!actual.segments.some(s=>(s.kind==='op'||s.kind==='ed')&&Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.start>=0&&s.end<=duration+.25&&s.end-s.start<=300&&s.end>s.start&&from>=s.start&&to<=s.end))return null;
  }
 }
 const actual=ctx.skipTimes.get(episode);
 const tail=validatedTail(c.tailSkipped,duration,c.position,actual&&Math.abs(actual.duration-duration)<=.25?actual.segments:[]);
 if(c.tailSkipped!==undefined&&!tail)return null;
 const covered=normalizePlayed([...played,...skips,...(tail?[tail]:[])],duration).reduce((n,[a,b])=>n+b-a,0);
 // The terminal event marks the episode; only observed/verified ranges add time.
 return covered;
}
/** Preserve manual history, reject unknown/mixed filler claims, never expand one
 * completion into earlier unwatched episodes. Out-of-order credits are recorded
 * independently; only contiguous known credits advance the tracker. */
export function planKodikProgress(raw:unknown,ctx:KodikProgressContext):KodikProgressPlan{
 if(!ep(ctx.aired)||!Number.isSafeInteger(ctx.contiguous)||ctx.contiguous<0||ctx.contiguous>ctx.aired)return {state:'invalid',reason:'context'};
 if(!Array.isArray(raw)||raw.length>128)return {state:'invalid',reason:'claim'};
 const markers=knownMarkers(ctx.markers),claims=new Map<number,Omit<KodikCreditRow,'action'>>();
 for(const c of raw){
  if(!obj(c)||!ep(c.episode)||c.episode>ctx.aired)return {state:'invalid',reason:'claim'};
  const episode=c.episode,kind=c.kind;
  let credit:Omit<KodikCreditRow,'action'>;
  if(kind==='played'){
   const duration=playedClaim(c,ctx,episode);
   if(duration===null)return {state:'invalid',reason:'claim'};
   credit={episode,kind,seconds:duration};
  }else if((kind==='filler'||kind==='recap')&&markers.get(episode)===kind&&c.explicit===true){
   credit={episode,kind,seconds:validVideoDuration(ctx.nominalSeconds)?ctx.nominalSeconds:null};
  }else return {state:'invalid',reason:'claim'};
  const previous=claims.get(episode);
  if(previous){
   if(previous.kind===credit.kind&&previous.seconds===credit.seconds)continue;
   if(previous.kind==='played'&&credit.kind!=='played')continue;
   if(previous.kind!=='played'&&credit.kind==='played'){claims.set(episode,credit);continue;}
   return {state:'invalid',reason:'claim'};
  }
  claims.set(episode,credit);
 }
 const rows:KodikCreditRow[]=[];
 for(const credit of claims.values()){
  const existing=ctx.existing.get(credit.episode);
  if(existing){
   if(existing!=='played'&&credit.kind==='played')rows.push({...credit,action:'replace_skip'});
   continue;
  }
  if(credit.episode>ctx.contiguous)rows.push({...credit,action:'insert'});
 }
 rows.sort((a,b)=>a.episode-b.episode);
 const known=new Set([...ctx.existing.keys(),...rows.map(r=>r.episode)]);
 let contiguous=ctx.contiguous;
 while(contiguous<ctx.aired&&known.has(contiguous+1))contiguous++;
 return {state:'ready',rows,contiguous,pending:[...known].filter(n=>ep(n)&&n>contiguous&&n<=ctx.aired).sort((a,b)=>a-b)};
}
