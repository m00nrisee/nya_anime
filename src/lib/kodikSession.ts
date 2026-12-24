import type {KodikEvent} from './kodikMessages';
import {updatePlaybackCheckpoint,creditExplicitSkip,type PlaybackCheckpoint,type PlayedRange} from '../../shared/playbackProgress';
import {activeSkipSegment,type SkipSegment} from '../../shared/skipTimes';
export interface SessionSelection{episode:number;season:number;trackId:string;singleEpisode:boolean}
interface PendingSkip {from:number;segment:SkipSegment;requestedAt:number;acknowledged:boolean}
export interface KodikSession{
 selection:SessionSelection;confirmed:boolean;playing:boolean;speed:number;duration:number|null;checkpoint:PlaybackCheckpoint|null;
 anchor:{position:number;at:number}|null;ended:boolean;endedEvent:boolean;pendingSkip:PendingSkip|null;
}
export function newKodikSession(selection:SessionSelection):KodikSession{
 return {selection,confirmed:false,playing:false,speed:1,duration:null,checkpoint:null,anchor:null,ended:false,endedEvent:false,pendingSkip:null};
}
/** Caller only invokes for an explicit user click on a duration-matched segment. No credit until actual seek and following tick. */
export function requestKodikSkip(s:KodikSession,segment:SkipSegment,at:number,manual=false):KodikSession{
 if(!s.confirmed||s.duration===null||!Number.isFinite(at)||s.pendingSkip||s.endedEvent)return s;
 const position=s.playing&&s.anchor&&at>=s.anchor.at&&at-s.anchor.at<=2200?s.anchor.position:manual&&!s.playing?s.checkpoint?.position:null;
 if(position==null)return s;
 const active=activeSkipSegment(position,s.duration,[segment]);if(!active)return s;
 return {...s,anchor:null,pendingSkip:{from:position,segment:active,requestedAt:at,acknowledged:false}};
}
/** A missing provider acknowledgement must not leave the controls locked. */
export function acceptKodikNativeSkip(s:KodikSession,label:string,segments:readonly SkipSegment[],at:number):KodikSession{
 const kind=['Пропустить опенинг','Пропустить вступление'].includes(label)?'op':['Пропустить эндинг','Пропустить титры'].includes(label)?'ed':null;
 if(!kind||!s.anchor||s.duration===null)return reduceKodikSession(s,{type:'skip',label},at);
 const segment=activeSkipSegment(s.anchor.position,s.duration,segments.filter(x=>x.kind===kind));
 if(!segment)return reduceKodikSession(s,{type:'skip',label},at);
 // The iframe already performs the seek. This only records a pending
 // observation. The normal reducer still requires matching seek and tick.
 return requestKodikSkip(s,segment,at);
}
export function expireKodikSkip(s:KodikSession,at:number):KodikSession{
 return s.pendingSkip&&Number.isFinite(at)&&at-s.pendingSkip.requestedAt>5000?{...s,pendingSkip:null,anchor:null}:s;
}
/** Restore only incomplete observed ranges of the exact source selected by caller, after actual duration and identity confirmed.
 * This does not seek or transfer position from the previous iframe; UI supplies the explicit resume click.
 */
export function restoreKodikCoverage(s:KodikSession,previous:PlaybackCheckpoint|null):KodikSession{
 if(!s.confirmed||s.duration===null||!previous||previous.complete||Math.abs(previous.duration-s.duration)>1)return s;
 const seeded=updatePlaybackCheckpoint(previous,{position:s.checkpoint?.position??0,duration:s.duration,played:s.checkpoint?.played??[]});
 if(!seeded)return s;
 return {...s,checkpoint:seeded,anchor:null,pendingSkip:null};
}
const validPending=(pending:PendingSkip|null,at:number)=>pending&&at>=pending.requestedAt&&at-pending.requestedAt<=5000?pending:null;
/** Samples are estimates, not authenticated proof. Never persist this reducer directly to D1.
 * Caller supplies events validated against the exact iframe and receive timestamp from a monotonic clock.
 */
export function reduceKodikSession(s:KodikSession,e:KodikEvent,at:number):KodikSession{
 if(!Number.isFinite(at)||at<0)return s;
 const pending=validPending(s.pendingSkip,at);
 const clear={...s,anchor:null,pendingSkip:null};
 switch(e.type){
 case 'episode':{
  const match=e.trackId===s.selection.trackId&&((e.episode===s.selection.episode&&e.season===s.selection.season)||(s.selection.singleEpisode&&e.episode===null&&e.season===null));
  if(!match)return newKodikSession(s.selection);
  return s.confirmed?{...s,pendingSkip:pending}:{...clear,confirmed:true};
 }
 case 'duration':{
  if(!Number.isFinite(e.seconds)||e.seconds<=0)return s;
  if(s.duration===e.seconds)return {...s,pendingSkip:pending};
  const changed=s.duration!==null&&Math.abs(s.duration-e.seconds)>1;
  return {...clear,duration:e.seconds,checkpoint:changed?null:s.checkpoint,ended:changed?false:s.ended,endedEvent:changed?false:s.endedEvent};
 }
 case 'play':case 'started':return {...clear,pendingSkip:pending,playing:true,ended:false,endedEvent:false};
 case 'pause':return {...clear,pendingSkip:pending,playing:false};
 case 'speed':return {...clear,pendingSkip:pending,speed:e.speed};
 case 'seek':{
  const acknowledged=pending&&Math.abs(e.seconds-pending.segment.end)<=1.1?{...pending,acknowledged:true}:null;
  return {...clear,pendingSkip:acknowledged,checkpoint:s.confirmed&&s.duration!==null?updatePlaybackCheckpoint(s.checkpoint,{position:e.seconds,duration:s.duration,played:[]}):s.checkpoint};
 }
 case 'position':return {...clear,pendingSkip:pending,checkpoint:s.confirmed&&s.duration!==null?updatePlaybackCheckpoint(s.checkpoint,{position:e.seconds,duration:s.duration,played:[]}):s.checkpoint};
 case 'skip':return clear; // native label lacks times; never credit from this event alone
 case 'time':{
  if(!s.confirmed||s.duration===null||!Number.isFinite(e.seconds)||e.seconds<0||e.seconds>s.duration+1)return clear;
  const position=Math.min(e.seconds,s.duration);
  let cp=s.checkpoint;
  if(pending){
   if(pending.acknowledged&&position>=pending.segment.end-.5&&position<=pending.segment.end+3){
    // The actual reported position caps the credited range (rounded provider ticks can differ by <=.5s).
    const segment={...pending.segment,end:Math.min(pending.segment.end,position)};
    cp=creditExplicitSkip(cp,{position:pending.from,duration:s.duration,played:[]},segment);
   }
   return {...s,pendingSkip:pending.acknowledged?null:pending,anchor:s.playing?{position,at}:null,checkpoint:updatePlaybackCheckpoint(cp,{position,duration:s.duration,played:[]})};
  }
  const old=s.anchor,delta=old?(at-old.at)/1000:0,advance=old?position-old.position:0;
  const plausible=s.playing&&old&&delta>=.4&&delta<=2.6&&advance>0&&advance<=s.speed*delta+0.75;
  const played:PlayedRange[]=plausible&&old?[[old.position,position]]:[];
  // If a skip request expired, anchor was unreliable; do not include that first interval.
  return {...s,pendingSkip:null,anchor:s.playing?{position,at}:null,checkpoint:updatePlaybackCheckpoint(cp,{position,duration:s.duration,played:s.pendingSkip?[]:played})};
 }
 case 'ended':{
  // The end notification drives navigation, not watching credit. If the
  // provider skipped a verified ED to the very end, it may omit the final tick.
  let cp=s.checkpoint;
  if(s.confirmed&&s.duration!==null&&pending?.acknowledged&&pending.segment.kind==='ed'&&Math.abs(pending.segment.end-s.duration)<=.5){
   cp=creditExplicitSkip(cp,{position:pending.from,duration:s.duration,played:[]},pending.segment);
  }
  const terminal=s.confirmed&&!!cp&&s.duration!==null&&cp.position>=s.duration-3;
  return {...clear,checkpoint:cp,playing:false,ended:s.confirmed&&!!cp?.complete,endedEvent:terminal};
 }
 default:return {...s,pendingSkip:pending};
 }
}

/** Auto skip is opt-in; never act on a missing/mismatched timecode or repeat a failed seek. */
export function automaticKodikSegment(s:KodikSession,times:{duration:number;segments:readonly SkipSegment[]}|null,prefs:{autoSkipOpening:boolean;autoSkipEnding:boolean},attempted:ReadonlySet<string>){
 if(!s.confirmed||!s.playing||s.duration===null||!s.anchor||s.pendingSkip||!times||Math.abs(times.duration-s.duration)>.25)return null;
 const segment=activeSkipSegment(s.anchor.position,s.duration,times.segments.filter(x=>x.kind==='op'?prefs.autoSkipOpening:prefs.autoSkipEnding));
 if(!segment)return null;
 const key=segment.kind+':'+segment.start+':'+segment.end;
 return attempted.has(key)?null:{segment,key};
}
