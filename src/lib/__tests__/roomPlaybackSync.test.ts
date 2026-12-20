import {describe,it,expect} from 'vitest';
import {initialContentEvidence,observeRoomContent,roomContentReady,roomContentMatches,roomTransport} from '../roomPlaybackSync';
import {newKodikSession} from '../kodikSession';
const session={...newKodikSession({episode:1,season:1,trackId:'1',singleEpisode:true}),confirmed:true,duration:1440,playing:true};
describe('room local interruptions',()=>{
 it('does not resend play on every poll during an ad or buffering',()=>{
  expect(roomTransport(true,true,false,false)).toBeNull();
  expect(roomTransport(true,true,false,true)).toBeNull();
  expect(roomTransport(false,true,false,false)).toBe('play');
  expect(roomTransport(true,false,true,true)).toBe('pause');
  expect(roomTransport(true,false,true,false)).toBeNull();
  expect(roomTransport(false,false,true,true)).toBeNull();
 });
 it('requires fresh consecutive episode ticks after local pause',()=>{
  let e=initialContentEvidence();
  e=observeRoomContent(e,{type:'time',seconds:10},session,1000);
  expect(roomContentReady(e,1000)).toBe(false);
  e=observeRoomContent(e,{type:'time',seconds:11},session,2000);
  expect(roomContentReady(e,2000)).toBe(true);
  e=observeRoomContent(e,{type:'pause'},{...session,playing:false},2100);
  expect(roomContentReady(e,2100)).toBe(false);
  e=observeRoomContent(e,{type:'time',seconds:12},session,32000);
  expect(roomContentReady(e,32000)).toBe(false);
  e=observeRoomContent(e,{type:'time',seconds:13},session,33000);
  expect(roomContentReady(e,33000)).toBe(true);
  expect(roomContentReady(e,40000)).toBe(false);
 });
 it('uses an exact-source saved duration to avoid treating pre-roll as the episode',()=>{
  let e=initialContentEvidence(1440);
  const ad={...session,duration:20};
  e=observeRoomContent(e,{type:'time',seconds:1},ad,1000);
  e=observeRoomContent(e,{type:'time',seconds:2},ad,2000);
  expect(roomContentReady(e,2000)).toBe(false);
  expect(roomContentMatches(e,ad)).toBe(false);
 });
 it('does not sync or complete an unrelated short duration after the content was identified',()=>{
  let e=observeRoomContent(initialContentEvidence(),{type:'time',seconds:12},session,1000);
  e=observeRoomContent(e,{type:'time',seconds:13},session,2000);
  const ad={...session,duration:30};
  e=observeRoomContent(e,{type:'duration',seconds:30},ad,3000);
  e=observeRoomContent(e,{type:'time',seconds:1},ad,4000);
  e=observeRoomContent(e,{type:'time',seconds:2},ad,5000);
  expect(roomContentReady(e,5000)).toBe(false);
  expect(roomContentMatches(e,ad)).toBe(false);
  e=observeRoomContent(e,{type:'duration',seconds:1440},session,6000);
  e=observeRoomContent(e,{type:'time',seconds:14},session,7000);
  e=observeRoomContent(e,{type:'time',seconds:15},session,8000);
  expect(roomContentReady(e,8000)).toBe(true);
  expect(roomContentMatches(e,session)).toBe(true);
 });
});
