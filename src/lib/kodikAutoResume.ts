import {playbackResumePoint,type PlaybackCheckpoint} from '../../shared/playbackProgress';
import type {KodikEvent} from './kodikMessages';
import type {KodikSession} from './kodikSession';

export type SavedResume={point:number;duration:number;attempts:number;sentAt:number;matchedAt:number|null;mismatchSince:number|null;failed:boolean};
export function savedResume(previous:PlaybackCheckpoint|null):SavedResume|null{
 const point=previous?playbackResumePoint(previous,previous.duration):0;
 return point>0&&previous?{point,duration:previous.duration,attempts:0,sentAt:0,matchedAt:null,mismatchSince:null,failed:false}:null;
}
export function retrySavedResume(s:SavedResume):SavedResume{
 return {...s,attempts:0,sentAt:0,matchedAt:null,mismatchSince:null,failed:false};
}
/** A seek echo or the provider's pre-play position is not proof of restoration.
 * Confirm only genuine playback ticks from the selected content, not a preroll. */
export function advanceSavedResume(s:SavedResume,event:KodikEvent,session:KodikSession,at:number):{pending:SavedResume|null;seek?:number}{
 if(!session.confirmed||session.duration===null)
  return {pending:{...s,matchedAt:null}};
 if(Math.abs(session.duration-s.duration)>1){
  const mismatchSince=s.mismatchSince??(event.type==='time'&&session.playing?at:null);
  return {pending:{...s,matchedAt:null,mismatchSince,failed:mismatchSince!==null&&at-mismatchSince>=8000}};
 }
 if(s.mismatchSince!==null)s=retrySavedResume(s);
 if(event.type==='play'||event.type==='started'||event.type==='pause')
  return {pending:{...s,matchedAt:null}};
 if(event.type!=='time'||!session.playing||!session.checkpoint)return {pending:s};
 if(Math.abs(event.seconds-s.point)<=Math.max(3,session.speed*3)+(s.matchedAt!==null?Math.min(3,(at-s.matchedAt)/1000*session.speed):0)){
  // Require successive actual video ticks, so a transient seek echo or
  // a reset during startup cannot replace the stored checkpoint.
  if(s.matchedAt!==null&&at-s.matchedAt>=400)return {pending:null};
  return {pending:{...s,matchedAt:s.matchedAt??at}};
 }
 const pending={...s,matchedAt:null};
 if(s.attempts<4&&(s.attempts===0||at-s.sentAt>=1800))
  return {pending:{...pending,attempts:s.attempts+1,sentAt:at},seek:s.point};
 if(s.attempts>=4&&at-s.sentAt>=3000)return {pending:{...pending,failed:true}};
 return {pending};
}
