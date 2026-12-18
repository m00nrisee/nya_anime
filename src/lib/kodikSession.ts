import type {KodikEvent} from './kodikMessages';
import {updatePlaybackCheckpoint,type PlaybackCheckpoint,type PlayedRange} from '../../shared/playbackProgress';
export interface SessionSelection{episode:number;season:number;trackId:string;singleEpisode:boolean}
export interface KodikSession{
 selection:SessionSelection;confirmed:boolean;playing:boolean;speed:number;duration:number|null;checkpoint:PlaybackCheckpoint|null;
 anchor:{position:number;at:number}|null;ended:boolean;
}
export function newKodikSession(selection:SessionSelection):KodikSession{
 return {selection,confirmed:false,playing:false,speed:1,duration:null,checkpoint:null,anchor:null,ended:false};
}
/** Samples are estimates, not authenticated proof of an episode watched. Never persist this reducer to D1 directly.
 * Caller supplies events validated against the exact iframe and receive timestamp from a monotonic clock.
 */
export function reduceKodikSession(s:KodikSession,e:KodikEvent,at:number):KodikSession{
 if(!Number.isFinite(at)||at<0)return s;
 const clear={...s,anchor:null};
 switch(e.type){
 case 'episode':{
  const match=e.trackId===s.selection.trackId&&((e.episode===s.selection.episode&&e.season===s.selection.season)||(s.selection.singleEpisode&&e.episode===null&&e.season===null));
  if(!match)return newKodikSession(s.selection);
  return {...clear,confirmed:true};
 }
 case 'duration':{
  if(!Number.isFinite(e.seconds)||e.seconds<=0)return s;
  const changed=s.duration!==null&&Math.abs(s.duration-e.seconds)>1;
  return {...clear,duration:e.seconds,checkpoint:changed?null:s.checkpoint,ended:changed?false:s.ended};
 }
 case 'play': case 'started':return {...clear,playing:true,ended:false};
 case 'pause':return {...clear,playing:false};
 case 'speed':return {...clear,speed:e.speed};
 case 'seek':case 'position':return {...clear,checkpoint:s.confirmed&&s.duration!==null?updatePlaybackCheckpoint(s.checkpoint,{position:e.seconds,duration:s.duration,played:[]}):s.checkpoint};
 case 'skip':return clear; // title alone provides neither a duration nor proof of a confirmed segment
 case 'time':{
  if(!s.confirmed||s.duration===null||!Number.isFinite(e.seconds)||e.seconds<0||e.seconds>s.duration+1)return clear;
  const position=Math.min(e.seconds,s.duration);
  const old=s.anchor,delta=old?(at-old.at)/1000:0,advance=old?position-old.position:0;
  const plausible=s.playing&&old&&delta>=.4&&delta<=2.6&&advance>0&&advance<=s.speed*delta+0.75;
  const played:PlayedRange[]=plausible&&old?[[old.position,position]]:[];
  // Pauses, waits, seeks, long gaps or unrealistic jumps cannot fill missing ranges.
  return {...s,anchor:s.playing?{position,at}:null,checkpoint:updatePlaybackCheckpoint(s.checkpoint,{position,duration:s.duration,played})};
 }
 case 'ended':return {...clear,playing:false,ended:s.confirmed&&!!s.checkpoint?.complete};
 default:return s;
 }
}
