import {describe,it,expect} from 'vitest';
import {newKodikSession,reduceKodikSession,type KodikSession} from '../kodikSession';
import type {KodikEvent} from '../kodikMessages';
const selection={episode:1,season:1,trackId:'7',singleEpisode:false};
const identity:KodikEvent={type:'episode',episode:1,season:1,trackId:'7',label:'Studio'};
function run(events:[KodikEvent,number][],s:KodikSession=newKodikSession(selection)){return events.reduce((x,[event,at])=>reduceKodikSession(x,event,at),s);}
const started=()=>run([[identity,0],[{type:'duration',seconds:100},0],[{type:'play'},0]]);
const time=(seconds:number):KodikEvent=>({type:'time',seconds});
describe('iframe session observations',()=>{
 it('credits adjacent observed ticks during playback only',()=>{expect(run([[time(1),1000],[time(2),2000],[time(3),3000]],started()).checkpoint?.covered).toBe(2);});
 it('does not credit anonymous events before exact episode confirmation',()=>{const s=run([[{type:'duration',seconds:100},0],[{type:'play'},0],[time(1),1000],[time(2),2000]]);expect(s.checkpoint).toBeNull();});
 it('rejects jumps, long gaps, and pause gaps',()=>{const s=run([[time(1),1000],[time(90),2000],[time(91),9000],[{type:'pause'},9100],[time(92),10000],[{type:'play'},11000],[time(93),12000]],started());expect(s.checkpoint?.covered).toBe(0);expect(s.checkpoint?.complete).toBe(false);});
 it('never treats a skip label, seek, or get_time response as watched',()=>expect(run([[time(1),1000],[{type:'skip',label:'Пропустить опенинг'},1100],[{type:'seek',seconds:70},1200],[{type:'position',seconds:71},1300],[time(72),2000]],started()).checkpoint?.covered).toBe(0));
 it('clears progress on different episode or translation',()=>{const s=run([[time(1),1000],[time(2),2000],[{...identity,trackId:'8'} as KodikEvent,2100],[time(3),3000]],started());expect(s.confirmed).toBe(false);expect(s.checkpoint).toBeNull();});
 it('clears previous montage when duration materially changes',()=>expect(run([[time(1),1000],[time(2),2000],[{type:'duration',seconds:110},2100]],started()).checkpoint).toBeNull());
 it('does not mark completion on end after seek',()=>expect(run([[time(1),1000],[{type:'seek',seconds:100},1500],[{type:'ended'},1600]],started()).ended).toBe(false));
 it('accepts end only after observed coverage; no extra seconds credited',()=>{const events:Array<[KodikEvent,number]>=Array.from({length:101},(_,i)=>[time(i),i*1000]);events.push([{type:'ended'},101000]);const s=run(events,started());expect(s.ended).toBe(true);expect(s.checkpoint?.covered).toBe(100);});
});
