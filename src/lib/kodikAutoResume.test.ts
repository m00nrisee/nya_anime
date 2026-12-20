import {describe,it,expect} from 'vitest';
import {savedResume,advanceSavedResume,retrySavedResume} from './kodikAutoResume';
import {newKodikSession,reduceKodikSession,restoreKodikCoverage} from './kodikSession';
import type {KodikEvent} from './kodikMessages';
import type {PlaybackCheckpoint} from '../../shared/playbackProgress';
const previous:PlaybackCheckpoint={position:622,duration:1440,played:[[0,622]],covered:622,approvedSkips:[],complete:false};
function harness(){
 let s=newKodikSession({episode:3,season:1,trackId:'735',singleEpisode:true});
 let p=savedResume(previous);
 return {
  event(e:KodikEvent,at:number){s=reduceKodikSession(s,e,at);const r=p?advanceSavedResume(p,e,s,at):{pending:null};p=r.pending;return r;},
  get session(){return s;},get pending(){return p;},
  retry(){if(p)p=retrySavedResume(p);}
 };
}
const identity={type:'episode',episode:null,season:null,trackId:'735',label:'2x2'} as const;
describe('automatic resume on native Play',()=>{
 it('seeks to 10:22 on actual playing, not on the initial iframe position',()=>{
  const h=harness();h.event(identity,0);h.event({type:'duration',seconds:1440},1);
  expect(h.event({type:'position',seconds:0},2).pending?.point).toBe(622);
  expect(h.event({type:'seek',seconds:622},3).pending).not.toBeNull();
  expect(h.event({type:'play'},100).seek).toBeUndefined();
  expect(h.event({type:'time',seconds:0},1000).seek).toBe(622);
  expect(h.event({type:'seek',seconds:622},1100).pending).not.toBeNull();
  expect(h.event({type:'time',seconds:623},2000).pending).not.toBeNull();
  expect(h.event({type:'time',seconds:624},3000).pending).toBeNull();
  const cp=restoreKodikCoverage(h.session,previous).checkpoint!;
  expect(cp.position).toBe(624);expect(cp.covered).toBeLessThan(625);
 });
 it('keeps the checkpoint through a preroll and a late duration update',()=>{
  const h=harness();h.event(identity,0);h.event({type:'duration',seconds:30},1);h.event({type:'play'},2);
  expect(h.event({type:'time',seconds:1},1000).seek).toBeUndefined();
  expect(h.event({type:'time',seconds:10},10000).pending?.failed).toBe(true);
  h.event({type:'ended'},30000);h.event({type:'duration',seconds:1440},30001);h.event({type:'started'},30002);
  expect(h.event({type:'time',seconds:0},31000).seek).toBe(622);
 });
 it('does not seek when the provider already continued from the saved position',()=>{
  const h=harness();h.event(identity,0);h.event({type:'duration',seconds:1440},1);h.event({type:'play'},2);
  expect(h.event({type:'time',seconds:622},1000).seek).toBeUndefined();
  expect(h.event({type:'time',seconds:623},2000)).toEqual({pending:null});
 });
 it('ignores a mismatched track and retries only on confirmed playback',()=>{
  const h=harness();h.event({...identity,trackId:'999'} as KodikEvent,0);h.event({type:'duration',seconds:1440},1);h.event({type:'play'},2);
  expect(h.event({type:'time',seconds:1},1000).seek).toBeUndefined();
  h.event(identity,2000);
  for(const at of [3000,5000,7000,9000])expect(h.event({type:'time',seconds:1},at).seek).toBe(622);
  expect(h.event({type:'time',seconds:2},12000).pending?.failed).toBe(true);
  h.retry();expect(h.event({type:'time',seconds:3},13000).seek).toBe(622);
 });
 it('does not resume completed episodes or an empty checkpoint',()=>{
  expect(savedResume({...previous,complete:true})).toBeNull();
  expect(savedResume(null)).toBeNull();
 });
});
