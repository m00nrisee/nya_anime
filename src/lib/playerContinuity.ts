import {parseKodikResume} from '../../shared/kodikResume';
import type {PlaybackCheckpoint} from '../../shared/playbackProgress';

export type SeekTarget={episode:number;t:number;nonce:number};
export function readSeek(value:unknown,count:number):{episode:number;t:number}|null{
 const v=value as {episode?:unknown;t?:unknown}|null;
 if(!v||typeof v.episode!=='number'||!Number.isSafeInteger(v.episode)||v.episode<1||v.episode>count||typeof v.t!=='number'||!Number.isFinite(v.t)||v.t<0||v.t>86400)return null;
 return {episode:v.episode,t:v.t};
}
export function urlSeek(search:string,count:number){
 const p=new URLSearchParams(search);return p.get('ep')?.trim()&&p.get('t')?.trim()?readSeek({episode:Number(p.get('ep')),t:Number(p.get('t'))},count):null;
}
export function roomCode(search:string){const code=new URLSearchParams(search).get('room');return code&&/^[a-zA-Z0-9_-]{1,64}$/.test(code)?code:null;}
export type EpisodePosition={episode:number;position:number;duration:number;updatedAt:number;complete:boolean};
export type LocalResume=EpisodePosition&{hash:string;track:string;checkpoint:PlaybackCheckpoint};
export function readLocalResume(key:string):LocalResume[]{
 try{
  const raw:unknown=JSON.parse(localStorage.getItem(key)??'[]');if(!Array.isArray(raw))return [];
  return raw.slice(0,200).flatMap(v=>{
   const cp=parseKodikResume(v?.checkpoint);
   return cp&&Number.isSafeInteger(v.episode)&&v.episode>0&&typeof v.hash==='string'&&/^[a-f0-9]{64}$/.test(v.hash)&&typeof v.track==='string'&&Number.isFinite(v.updatedAt)?[{episode:v.episode,hash:v.hash,track:v.track,checkpoint:cp,position:cp.position,duration:cp.duration,complete:cp.complete,updatedAt:v.updatedAt}]:[];
  });
 }catch{return [];}
}
export function saveLocalResume(key:string,value:LocalResume){
 try{const old=readLocalResume(key).filter(x=>x.episode!==value.episode||x.track!==value.track);localStorage.setItem(key,JSON.stringify([value,...old].slice(0,200)));}catch{/* storage unavailable */}
}
export function latestEpisodePositions(items:readonly EpisodePosition[]){
 const map=new Map<number,EpisodePosition>();for(const x of items){if(!Number.isSafeInteger(x.episode)||x.episode<1||!Number.isFinite(x.position)||!Number.isFinite(x.duration)||x.duration<=0||x.position<0||x.position>x.duration||!Number.isFinite(x.updatedAt))continue;const old=map.get(x.episode);if(!old||x.updatedAt>old.updatedAt)map.set(x.episode,x);}return map;
}
export function partialPercent(p:EpisodePosition|undefined){return p&&!p.complete&&p.duration>0&&p.position>0?Math.min(100,100*p.position/p.duration):0;}
