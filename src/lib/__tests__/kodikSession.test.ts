import {describe,it,expect} from 'vitest';
import {newKodikSession,reduceKodikSession,requestKodikSkip,restoreKodikCoverage,expireKodikSkip,acceptKodikNativeSkip,automaticKodikSegment,type KodikSession} from '../kodikSession';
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
 it('allows navigation but does not mark completion on end after seek',()=>{
 const s=run([[time(1),1000],[{type:'seek',seconds:100},1500],[{type:'ended'},1600]],started());
 expect(s.ended).toBe(false);expect(s.endedEvent).toBe(true);expect(s.checkpoint?.complete).toBe(false);
 });
 it('does not navigate from an unconfirmed or nonterminal end event',()=>{
 expect(run([[{type:'ended'},1000]]).endedEvent).toBe(false);
 expect(run([[time(15),1000],[{type:'ended'},2000]],started()).endedEvent).toBe(false);
 });
 it('accepts end only after observed coverage; no extra seconds credited',()=>{const events:Array<[KodikEvent,number]>=Array.from({length:101},(_,i)=>[time(i),i*1000]);events.push([{type:'ended'},101000]);const s=run(events,started());expect(s.ended).toBe(true);expect(s.checkpoint?.covered).toBe(100);});
});

describe('explicit skip and exact-source resume',()=>{
 const op={kind:'op' as const,start:0,end:20};
 const initial=()=>run([[time(1),1000],[time(2),2000]],started());
 it('does not credit a click until actual seek and subsequent tick confirm',()=>{
  const s=requestKodikSkip(initial(),op,2100);expect(s.pendingSkip).not.toBeNull();
  expect(s.checkpoint?.approvedSkips).toBeUndefined();
  const ack=run([[{type:'seek',seconds:20},2300]],s);expect(ack.checkpoint?.approvedSkips).toBeUndefined();
  const done=run([[time(20),3000]],ack);expect(done.checkpoint?.approvedSkips).toEqual([[2,20]]);expect(done.checkpoint?.covered).toBe(1);
 });
 it('allows a manual skip while paused and retains acknowledgement through repeated metadata',()=>{
  const paused=run([[{type:'pause'},2100]],initial());
  expect(requestKodikSkip(paused,op,5000)).toBe(paused);
  const pending=requestKodikSkip(paused,op,5000,true);
  expect(pending.pendingSkip?.from).toBe(2);
  const done=run([[identity,5100],[{type:'duration',seconds:100},5200],[{type:'seek',seconds:20},5300],[time(20),5400]],pending);
  expect(done.checkpoint?.approvedSkips).toEqual([[2,20]]);
  expect(done.playing).toBe(false);
 });
 it('rejects stale clicks, skipped seek event, failed seek, and late acknowledgement',()=>{
  const start=initial();
  expect(requestKodikSkip(start,op,5000)).toBe(start);
  const s=requestKodikSkip(start,op,2100);
  expect(run([[time(20),3000]],s).checkpoint?.approvedSkips).toBeUndefined();
  expect(run([[{type:'seek',seconds:80},2300],[time(80),3000]],s).checkpoint?.approvedSkips).toBeUndefined();
  expect(run([[{type:'seek',seconds:20},8500],[time(20),9000]],s).checkpoint?.approvedSkips).toBeUndefined();
 });
 it('does not restore completed or different-duration coverage',()=>{
  const old=initial().checkpoint!;
  expect(restoreKodikCoverage(started(),old).checkpoint?.covered).toBe(1);
  expect(restoreKodikCoverage(started(),{...old,duration:200}).checkpoint).toBeNull();
  expect(restoreKodikCoverage(started(),{...old,complete:true}).checkpoint).toBeNull();
 });
 it('credits the native opening button only with matching timecodes, seek and tick',()=>{
  const s=acceptKodikNativeSkip(initial(),'Пропустить опенинг',[op],2100);
  expect(s.pendingSkip).not.toBeNull();
  expect(run([[{type:'seek',seconds:20},2300],[time(20),3000]],s).checkpoint?.approvedSkips).toEqual([[2,20]]);
  for(const wrong of [acceptKodikNativeSkip(initial(),'Пропустить',[op],2100),acceptKodikNativeSkip(initial(),'Пропустить эндинг',[op],2100),acceptKodikNativeSkip(initial(),'Пропустить опенинг',[],2100)])
   expect(run([[{type:'seek',seconds:20},2300],[time(20),3000]],wrong).checkpoint?.approvedSkips).toBeUndefined();
 });
 it('keeps verified native skip through pause/play and confirms terminal ending on ended',()=>{
 const ed={kind:'ed' as const,start:80,end:100};
 const base=run([[time(81),1000],[time(82),2000]],started());
 const s=acceptKodikNativeSkip(base,'Пропустить титры',[ed],2100);
 const done=run([[{type:'seek',seconds:100},2300],[{type:'pause'},2400],[{type:'ended'},2500]],s);
 expect(done.checkpoint?.approvedSkips).toEqual([[82,100]]);
 expect(done.endedEvent).toBe(true);expect(done.checkpoint?.complete).toBe(false);
 const opAlias=acceptKodikNativeSkip(initial(),'Пропустить вступление',[op],2100);
 expect(run([[{type:'pause'},2200],[{type:'seek',seconds:20},2300],[{type:'play'},2400],[time(20),3000]],opAlias).checkpoint?.approvedSkips).toEqual([[2,20]]);
 });
 it('auto skip is separate opt-in for each segment and never repeats a command',()=>{
 const base=initial(),times={duration:100,segments:[op]};
 expect(automaticKodikSegment(base,times,{autoSkipOpening:false,autoSkipEnding:true},new Set())).toBeNull();
 expect(automaticKodikSegment(base,{...times,duration:101},{autoSkipOpening:true,autoSkipEnding:true},new Set())).toBeNull();
 expect(automaticKodikSegment(base,times,{autoSkipOpening:true,autoSkipEnding:false},new Set())).toEqual({segment:op,key:'op:0:20'});
 expect(automaticKodikSegment(base,times,{autoSkipOpening:true,autoSkipEnding:true},new Set(['op:0:20']))).toBeNull();
 });
 it('unlocks timed-out commands without credit',()=>{
  const s=requestKodikSkip(initial(),op,2100);
  expect(expireKodikSkip(s,7000)).toBe(s);
  const expired=expireKodikSkip(s,7200);
  expect(expired.pendingSkip).toBeNull();
  expect(expired.checkpoint?.approvedSkips).toBeUndefined();
  expect(run([[time(20),8000]],expired).checkpoint?.covered).toBe(1);
 });
 it('identity mismatch cancels pending skip',()=>{
  const s=requestKodikSkip(initial(),op,2100);
  expect(run([[{...identity,trackId:'8'} as KodikEvent,2200],[{type:'seek',seconds:20},2300],[time(20),3000]],s).checkpoint).toBeNull();
 });
});
