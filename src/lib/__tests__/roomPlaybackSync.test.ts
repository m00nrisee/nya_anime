import {describe,it,expect} from 'vitest';
import {initialContentEvidence,observeRoomContent,roomContentReady,roomContentMatches,roomTransport,nativeRoomPlay,nativeRoomSeek,isRoomSeekEcho} from '../roomPlaybackSync';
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

const paused={state:{episode:1,playing:false,position:10,stateAt:100},pause:{byMe:true,canResume:true,requested:false,requestByMe:false},host:true,closed:false};
const guest={...paused,host:false,pause:{...paused.pause,byMe:false,canResume:false}};
describe('native fullscreen room controls',()=>{
 it('starts and resumes only from confirmed native playback, never on a sync tick alone',()=>{
  expect(nativeRoomPlay(paused,true,true)).toBe('resume');
  expect(nativeRoomPlay(paused,false,true)).toBeNull();
  expect(nativeRoomPlay(paused,true,false)).toBeNull();
  expect(nativeRoomPlay({...paused,state:{...paused.state,playing:true}},true,true)).toBeNull();
  expect(nativeRoomPlay({...paused,closed:true},true,true)).toBeNull();
 });
 it('requests continuation instead of allowing a guest to override another pause',()=>{
  expect(nativeRoomPlay(guest,true,true)).toBe('request');
  expect(nativeRoomPlay({...guest,pause:{...guest.pause,requested:true}},true,true)).toBe('pause');
 });
 it('never bypasses a pending ad/buffer wait even for a host',()=>{
  expect(nativeRoomPlay({...paused,waiting:{count:2,byMe:true}},true,true)).toBe('recover');
  expect(nativeRoomPlay({...paused,waiting:{count:1,byMe:false}},true,true)).toBe('request');
  expect(nativeRoomPlay({...paused,waiting:{count:1,byMe:true}},false,true)).toBeNull();
 });
 it('publishes only host seeks on confirmed content and suppresses command echoes',()=>{
  expect(nativeRoomSeek(paused,60,1440,true,false,false)).toBe('publish');
  expect(nativeRoomSeek(guest,60,1440,true,false,false)).toBe('restore');
  expect(nativeRoomSeek({...paused,waiting:{count:1,byMe:true}},60,1440,true,false,false)).toBeNull();
  expect(nativeRoomSeek({...paused,waiting:{count:1,byMe:false}},60,1440,true,false,false)).toBe('restore');
  expect(nativeRoomSeek(paused,60,1440,false,false,false)).toBeNull();
  expect(nativeRoomSeek(paused,60,1440,true,true,false)).toBeNull();
  expect(nativeRoomSeek(paused,60,1440,true,false,true)).toBeNull();
  expect(nativeRoomSeek(paused,5000,1440,true,false,false)).toBeNull();
  expect(isRoomSeekEcho({seconds:60,at:1000},60.6,2000)).toBe(true);
  expect(isRoomSeekEcho({seconds:60,at:1000},90,2000)).toBe(false);
  expect(isRoomSeekEcho({seconds:60,at:1000},60,4000)).toBe(false);
 });
});
