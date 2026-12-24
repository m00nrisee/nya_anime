import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Select} from './ds';
import {selectPreviewTrack} from '../lib/watchPreview';
import type {PlaybackCatalog} from '../../shared/playback';
import type {PlaybackSource} from '../../shared/playbackSource';
import {creditFinalSeconds,remainingStorySeconds,NEXT_EPISODE_SECONDS,type PlaybackCheckpoint} from '../../shared/playbackProgress';
import type {PlayerPreferences} from '../../shared/playerPreferences';
import {activeSkipSegment,validVideoDuration,type SkipTimesResult,type SkipSegment} from '../../shared/skipTimes';
import {api,ApiError} from '../lib/api';
import {parseKodikResume} from '../../shared/kodikResume';
import {decodeKodikMessage,encodeKodikCommand,type KodikCommand} from '../lib/kodikMessages';
import {newKodikSession,reduceKodikSession,requestKodikSkip,restoreKodikCoverage,expireKodikSkip,acceptKodikNativeSkip,autoSkipAllowed,segmentKey} from '../lib/kodikSession';

import {savedResume,advanceSavedResume,retrySavedResume} from '../lib/kodikAutoResume';
import {readLocalResume,saveLocalResume,type EpisodePosition,type SeekTarget} from '../lib/playerContinuity';
import {syncedPosition,type RoomSync} from '../lib/playerRoom';
import {initialContentEvidence,observeRoomContent,roomContentReady,roomTransport,roomContentMatches,nativeRoomPlay,nativeRoomSeek,isRoomSeekEcho,type RoomSeekEcho} from '../lib/roomPlaybackSync';
import type {RoomState} from '../../shared/communityPlus';
import {PlayerMoments} from './PlayerMoments';
import {recordCommentPlayback} from '../lib/commentPlayback';
import {TvPlayerStage,TvPlayerControls,useTvPlayerRemote,useStageFullscreen} from './TvPlayerRemote';
import {tvSeekTarget} from '../lib/tvPlayerRemote';
import {keysBusy,playerKey,spacePressesControl} from '../lib/playerKeys';
import {SkipPrompt} from './SkipPrompt';
type RoomAction=Partial<Pick<RoomState,'episode'|'position'|'playing'>>;
type Source=Extract<PlaybackSource,{state:'available'}>;
type WatchSample={id:string;checkpoint:PlaybackCheckpoint};
function safeSource(value:PlaybackSource,animeId:number,episode:number,trackId:string):Source|null{
 if(value.state!=='available'||value.animeId!==animeId||value.episode!==episode||value.trackId!==trackId||!Number.isSafeInteger(value.season)||value.season<1)return null;
 try{const u=new URL(value.url);return u.protocol==='https:'&&u.origin===value.origin&&u.origin!==window.location.origin&&!u.username&&!u.password&&!u.search&&!u.hash?value:null;}catch{return null;}
}
const sourceKey=(s:Source)=>JSON.stringify([s.animeId,s.episode,s.season,s.trackId,s.url]);
async function hashSource(url:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
const verifiedSegments=(times:SkipTimesResult|null,duration:number|null):readonly SkipSegment[]=>times?.state==='available'&&duration!==null&&Math.abs(times.duration-duration)<=.25?times.segments:[];
function IframePlayer({source,previous,prefs,onPrefs,onCheckpoint,onEnd,canAdvance,autoStart,apiBase,onAutoStarted,seekTarget,onSeekHandled,room,roomActive,onRoomAction,onRoomWait,onRoomRequest}:{seekTarget:SeekTarget|null;onSeekHandled:(nonce:number)=>void;room:RoomSync|null;roomActive:boolean;onRoomAction:(p:RoomAction)=>void;onRoomWait:(waiting:boolean)=>void;onRoomRequest:()=>void;source:Source;previous:PlaybackCheckpoint|null;prefs:PlayerPreferences;onPrefs:(p:Partial<PlayerPreferences>)=>void;onCheckpoint:(cp:PlaybackCheckpoint,force?:boolean,watch?:WatchSample)=>void;onEnd:(cp:PlaybackCheckpoint,watch?:WatchSample,manual?:boolean)=>void;canAdvance:boolean;autoStart:boolean;apiBase:string;onAutoStarted:()=>void}){
 const frame=useRef<HTMLIFrameElement|null>(null);
 const tvRemote=useTvPlayerRemote();
 const fullscreen=useStageFullscreen();
 const [gesturePaused,setGesturePaused]=useState(false);
 const gestureTimer=useRef<number|undefined>(undefined);
 const clearGesture=()=>{if(gestureTimer.current!==undefined)window.clearTimeout(gestureTimer.current);gestureTimer.current=undefined;};
 useEffect(()=>clearGesture,[]);
 const [session,setSession]=useState(()=>newKodikSession({episode:source.episode,season:source.season,trackId:source.trackId,singleEpisode:true}));
 const observed=useRef(newKodikSession({episode:source.episode,season:source.season,trackId:source.trackId,singleEpisode:true}));
 const [startOnLoad]=useState(autoStart);
 const startPending=useRef(startOnLoad);
 const startTimers=useRef<number[]>([]);
 const [startBlocked,setStartBlocked]=useState(false);
 const [watchId]=useState(()=>crypto.randomUUID());
 const attempted=useRef(new Set<string>());
 const retried=useRef(new Set<string>());
 const resumeSentAt=useRef(0),resumeAttempts=useRef(0),seenTarget=useRef(0),lastEmit=useRef(0),roomApplied=useRef<RoomSync|null>(null),roomSentAt=useRef(-10000),roomPending=useRef<{stateAt:number;until:number}|null>(null),contentEvidence=useRef(initialContentEvidence(previous?.duration));
 const watchSample=():WatchSample|undefined=>observed.current.checkpoint?{id:watchId,checkpoint:observed.current.checkpoint}:undefined;
 const current=useRef(session),latest=useRef({prefs,onPrefs,onCheckpoint,onEnd,seekTarget,onSeekHandled,room,roomActive,onRoomAction,onRoomWait,onRoomRequest});latest.current={prefs,onPrefs,onCheckpoint,onEnd,seekTarget,onSeekHandled,room,roomActive,onRoomAction,onRoomWait,onRoomRequest};
 const roomGrace=useRef(0),lastReadyAt=useRef(0),lastWaitReport=useRef(-10000);
 const seekEcho=useRef<RoomSeekEcho|null>(null),pauseEcho=useRef(-10000),playEcho=useRef(-10000),nativeRequestAt=useRef(-10000),nativePlayIntent=useRef<number|null>(null);
 const restored=useRef(false),finished=useRef(false),prefsApplied=useRef(false),resumeOffered=useRef<number|null>(null),autoResumeSent=useRef(false);
 const savedPending=useRef(roomActive?null:savedResume(previous));
 const resumePending=()=>savedPending.current!==null||resumeOffered.current!==null;
 const [resumeFailed,setResumeFailed]=useState(false);
 const [times,setTimes]=useState<SkipTimesResult|null>(null);
 const latestTimes=useRef(times);latestTimes.current=times;
 function send(command:KodikCommand){
  const v=encodeKodikCommand(command,source.origin,[source.origin]);if(v){
   if(latest.current.roomActive){
    if(command.method==='seek')seekEcho.current={seconds:command.seconds,at:performance.now()};
    if(command.method==='pause')pauseEcho.current=performance.now();
    if(command.method==='play')playEcho.current=performance.now();
   }
   frame.current?.contentWindow?.postMessage(v.message,v.targetOrigin);
  }
 }
 function stopAutoStart(){
  startPending.current=false;
  for(const timer of startTimers.current)window.clearTimeout(timer);
  startTimers.current=[];setStartBlocked(false);onAutoStarted();
 }
 function tryAutoStart(){
  if(!startPending.current||latest.current.roomActive&&!latest.current.room?.room.state.playing)return;
  send({method:'play'});
 }
 function onFrameLoad(){
  if(latest.current.roomActive){if(latest.current.room?.room.state.playing)send({method:'play'});return;}
  if(!startPending.current)return;
  for(const timer of startTimers.current)window.clearTimeout(timer);
  tryAutoStart();
  startTimers.current=[window.setTimeout(tryAutoStart,700),window.setTimeout(tryAutoStart,1800),window.setTimeout(()=>{if(startPending.current)setStartBlocked(true);},4000)];
 }
 useEffect(()=>()=>{for(const timer of startTimers.current)window.clearTimeout(timer);},[]);
 function applyPreferences(p:PlayerPreferences){
  send({method:'volume',volume:p.volume});send({method:p.muted?'mute':'unmute'});send({method:'speed',speed:latest.current.roomActive?1:Math.min(2,p.rate)});
 }
 useEffect(()=>{
  const receive=(e:MessageEvent)=>{
   const event=decodeKodikMessage(e,frame.current?.contentWindow,source.origin,[source.origin]);if(!event)return;
   if(startPending.current&&(event.type==='started'||event.type==='play'||(event.type==='time'&&event.seconds>0)))stopAutoStart();
   const before=current.current;
   if(event.type==='play'||event.type==='started'||event.type==='ended')setGesturePaused(false);
   const at=performance.now(),known=latestTimes.current,priorEvidence=contentEvidence.current;
   let next=event.type==='skip'&&known?.state==='available'&&before.duration!==null&&Math.abs(known.duration-before.duration)<=.25
    ?acceptKodikNativeSkip(before,event.label,known.segments,at):reduceKodikSession(before,event,at);
   observed.current=event.type==='skip'&&known?.state==='available'&&observed.current.duration!==null&&Math.abs(known.duration-observed.current.duration)<=.25
    ?acceptKodikNativeSkip(observed.current,event.label,known.segments,at):reduceKodikSession(observed.current,event,at);
   if((before.confirmed&&!next.confirmed)||(before.duration!==null&&next.duration!==null&&Math.abs(before.duration-next.duration)>1)){
    // A new identity or montage cannot use a previously offered position.
    resumeOffered.current=null;autoResumeSent.current=false;resumeAttempts.current=0;restored.current=true;finished.current=false;prefsApplied.current=false;attempted.current.clear();retried.current.clear();resumeSentAt.current=0;
   }
   if(next.confirmed&&next.duration!==null&&!restored.current){
    restored.current=true;
    if(!savedPending.current)next=restoreKodikCoverage(next,previous);
   }
   const ctx=latest.current;
   let resumed=false;
   if(!ctx.roomActive&&ctx.seekTarget?.episode===source.episode&&ctx.seekTarget.nonce!==seenTarget.current&&next.confirmed&&next.duration!==null){
    seenTarget.current=ctx.seekTarget.nonce;resumeOffered.current=Math.min(ctx.seekTarget.t,Math.max(0,next.duration-.1));if(savedPending.current)next=restoreKodikCoverage(next,previous);savedPending.current=null;setResumeFailed(false);autoResumeSent.current=true;resumeAttempts.current=1;resumeSentAt.current=at;send({method:'seek',seconds:resumeOffered.current});ctx.onSeekHandled(ctx.seekTarget.nonce);resumed=true;
   }
   if(ctx.roomActive&&ctx.room?.room.state.episode===source.episode){
    const rs=ctx.room, shared=rs.room.state;
    const oldEvidence=contentEvidence.current;
    contentEvidence.current=observeRoomContent(oldEvidence,event,next,at);
    const ready=roomContentReady(contentEvidence.current,at);
    if(ready)lastReadyAt.current=at;
    const nativePauseEcho=event.type==='pause'&&at-pauseEcho.current<=2500;
    if(event.type==='pause')pauseEcho.current=-10000;
    const nativeSeekEcho=event.type==='seek'&&isRoomSeekEcho(seekEcho.current,event.seconds,at);
    if(event.type==='seek'&&nativeSeekEcho)seekEcho.current=null;
    const pending=roomPending.current;
    if(pending&&(pending.stateAt!==shared.stateAt||at>=pending.until))roomPending.current=null;
    // A confirmed native Play starts/resumes the shared room, including iframe fullscreen.
    // Only the pause owner may do this; other viewers request continuation instead.
    if(shared.playing||nativePlayIntent.current!==shared.stateAt||event.type==='pause'&&!nativePauseEcho)nativePlayIntent.current=null;
    if((event.type==='play'||event.type==='started')&&!shared.playing&&at-playEcho.current>2500)
      nativePlayIntent.current=shared.stateAt;
    // Ongoing playback while another viewer pauses is not an attempt to resume.
    const playAction=nativeRoomPlay(rs.room,ready,nativePlayIntent.current===shared.stateAt);

    if(playAction==='resume'&&!roomPending.current){
      roomPending.current={stateAt:shared.stateAt,until:at+4000};ctx.onRoomAction({playing:true});resumed=true;
    }else if(playAction==='request'&&at-nativeRequestAt.current>=3000){
      nativeRequestAt.current=at;nativePlayIntent.current=null;ctx.onRoomRequest();
    }
    // Host's own seek is distinct from the echo of a Nya-issued seek.
    if(event.type==='seek'&&!roomPending.current){
      const seekAction=nativeRoomSeek(rs.room,event.seconds,next.duration,roomContentMatches(oldEvidence,next)&&(roomContentReady(oldEvidence,at)||!shared.playing),nativeSeekEcho,!!before.pendingSkip);
      if(seekAction==='publish'&&(roomContentReady(oldEvidence,at)||!shared.playing)){
        roomPending.current={stateAt:shared.stateAt,until:at+4000};ctx.onRoomAction({position:event.seconds});resumed=true;
      }else if(seekAction==='restore'&&next.duration!==null){
        roomSentAt.current=at;send({method:'seek',seconds:Math.min(next.duration,Math.max(0,syncedPosition(rs)))});resumed=true;
      }
    }
    // Local interruption reports are separate from manual pause ownership.
    if(shared.playing&&!next.endedEvent&&at-roomGrace.current>=1500&&at-lastWaitReport.current>=1500&&
       ((event.type==='pause'&&!nativePauseEcho)||(event.type==='duration'&&oldEvidence.duration!==null&&!roomContentMatches(oldEvidence,next)))){
      lastWaitReport.current=at;ctx.onRoomWait(true);
    }
    if(rs.room.waiting?.byMe&&ready&&at-lastWaitReport.current>=1200){
      lastWaitReport.current=at;ctx.onRoomWait(false);
    }
    // A verified OP/ED skip is a special case: publish only after the documented seek + tick acknowledgement.
    if(rs.room.host&&shared.playing&&event.type==='time'&&before.pendingSkip?.acknowledged&&!next.pendingSkip&&next.checkpoint&&
      oldEvidence.duration!==null&&next.duration!==null&&Math.abs(oldEvidence.duration-next.duration)<=1&&Math.abs(event.seconds-before.pendingSkip.segment.end)<=3){
      roomPending.current={stateAt:shared.stateAt,until:at+3000};ctx.onRoomAction({position:next.checkpoint.position});resumed=true;
    }
    // Do not seek/play repeatedly while the provider is stalled or playing an unverified segment.
    // After normal episode ticks resume, converge to the current room point.
    if(ready&&event.type==='time'&&!roomPending.current&&!next.pendingSkip&&at-roomSentAt.current>=1800&&next.duration!==null){
     const point=Math.min(next.duration,Math.max(0,syncedPosition(rs)));
     if(!shared.playing&&!rs.room.waiting?.byMe){
      roomSentAt.current=at;send({method:'pause'});resumed=true;
     }else if(shared.playing&&Math.abs(event.seconds-point)>2){
      roomSentAt.current=at;send({method:'seek',seconds:point});resumed=true;
     }
    }
    resumeOffered.current=null;savedPending.current=null;setResumeFailed(false);
   }else if(!resumed&&!ctx.roomActive&&next.confirmed&&next.duration!==null&&resumeOffered.current!==null){
    const point=resumeOffered.current;
    if(autoResumeSent.current&&(event.type==='seek'||event.type==='time'||event.type==='position')&&Math.abs((next.checkpoint?.position??-100)-point)<=3){
     resumeOffered.current=null;setResumeFailed(false);
    }else if((next.playing||event.type==='time'||event.type==='seek')&&resumeAttempts.current<4&&(!autoResumeSent.current||at-resumeSentAt.current>=1800)){
     autoResumeSent.current=true;resumeAttempts.current++;resumeSentAt.current=at;resumed=true;send({method:'seek',seconds:point});
    }else if(resumeAttempts.current>=4&&at-resumeSentAt.current>=3000)setResumeFailed(true);
   }
   if(!ctx.roomActive&&!resumed&&savedPending.current){
    const result=advanceSavedResume(savedPending.current,event,next,at);
    savedPending.current=result.pending;
    if(result.seek!==undefined){send({method:'seek',seconds:result.seek});resumed=true;}
    if(!result.pending){next=restoreKodikCoverage(next,previous);setResumeFailed(false);}
    else setResumeFailed(result.pending.failed);
   }
   current.current=next;setSession(next);
   if(event.type==='episode'&&next.confirmed&&!prefsApplied.current){prefsApplied.current=true;applyPreferences(latest.current.prefs);}
   if(next.confirmed&&event.type==='volume')latest.current.onPrefs({volume:event.volume,muted:event.muted});
   if(next.confirmed&&event.type==='speed'){if(ctx.roomActive){if(event.speed!==1)send({method:'speed',speed:1});}else ctx.onPrefs({rate:event.speed});}
   if(next.confirmed&&next.checkpoint&&!finished.current&&!resumePending()&&!resumed&&(!ctx.roomActive||roomContentMatches(contentEvidence.current,next))&&['time','position','seek','pause'].includes(event.type)){
    ctx.onCheckpoint(next.checkpoint,event.type==='pause',watchSample());
    if(at-lastEmit.current>=5000){lastEmit.current=at;recordCommentPlayback(source.animeId,source.episode,next.checkpoint.position);window.dispatchEvent(new CustomEvent('nya:player-time',{detail:{episode:source.episode,t:next.checkpoint.position}}));}
   }
   if(next.endedEvent&&next.checkpoint&&!finished.current&&!resumePending()&&(!ctx.roomActive||ctx.room?.room.state.playing&&roomContentMatches(priorEvidence,next)&&(roomContentReady(priorEvidence,at)||before.pendingSkip?.acknowledged))){finished.current=true;latest.current.onEnd(next.checkpoint,watchSample());}
  };
  window.addEventListener('message',receive);return()=>{window.removeEventListener('message',receive);const cp=current.current.checkpoint;if(current.current.confirmed&&cp&&!finished.current&&!resumePending()&&(!latest.current.roomActive||roomContentMatches(contentEvidence.current,current.current)))latest.current.onCheckpoint(cp,true,watchSample());};
 },[source.origin]);
 useEffect(()=>{
  if(!room||room.room.state.episode!==source.episode)return;
  const previousRoom=roomApplied.current;
  roomApplied.current=room;
  const s=current.current,at=performance.now();
  if(room.room.state.playing&&!previousRoom?.room.state.playing){roomGrace.current=at;lastReadyAt.current=at;}
  // Another participant may report first while this iframe is also stalled.
  if(previousRoom?.room.state.playing&&room.room.waiting?.count&&!room.room.waiting.byMe&&!roomContentReady(contentEvidence.current,at)&&!s.endedEvent&&at-lastWaitReport.current>=1500){
    lastWaitReport.current=at;latest.current.onRoomWait(true);
  }
  const action=roomTransport(previousRoom?.room.state.playing,room.room.state.playing,s.playing,roomContentReady(contentEvidence.current,at));
  if(action&&!(action==='pause'&&room.room.waiting?.byMe)){roomSentAt.current=at;send({method:action});}
  // Drift is corrected on fresh main-content ticks, not by polling a stalled iframe.
 },[room,source.episode]);
 useEffect(()=>{
  if(!roomActive)return;
  const timer=window.setInterval(()=>{
   const ctx=latest.current,rs=ctx.room,at=performance.now(),s=current.current;
   if(!rs||rs.room.state.episode!==source.episode||s.endedEvent||finished.current)return;
   if(rs.room.state.playing&&at-roomGrace.current>=5000&&at-lastReadyAt.current>=5000&&at-lastWaitReport.current>=2500&&!roomContentReady(contentEvidence.current,at)){
    lastWaitReport.current=at;ctx.onRoomWait(true);
   }else if(rs.room.waiting?.byMe&&roomContentReady(contentEvidence.current,at)&&at-lastWaitReport.current>=1500){
    lastWaitReport.current=at;ctx.onRoomWait(false);
   }
  },750);return()=>window.clearInterval(timer);
 },[roomActive,source.episode]);
 useEffect(()=>{
  if(!seekTarget||seekTarget.episode!==source.episode||roomActive)return;
  const s=current.current;if(!s.confirmed||s.duration===null||seenTarget.current===seekTarget.nonce)return;
  seenTarget.current=seekTarget.nonce;if(savedPending.current){current.current=restoreKodikCoverage(s,previous);setSession(current.current);}savedPending.current=null;setResumeFailed(false);resumeOffered.current=Math.min(seekTarget.t,Math.max(0,s.duration-.1));resumeAttempts.current=1;autoResumeSent.current=true;resumeSentAt.current=performance.now();send({method:'seek',seconds:resumeOffered.current});onSeekHandled(seekTarget.nonce);
 },[seekTarget,source.episode,roomActive,session.confirmed,session.duration]);
 useEffect(()=>{
  const flush=()=>{const s=current.current;if(s.confirmed&&s.checkpoint&&!finished.current&&!resumePending()&&(!latest.current.roomActive||roomContentMatches(contentEvidence.current,s)))latest.current.onCheckpoint(s.checkpoint,true,watchSample());};
  const hidden=()=>{if(document.visibilityState==='hidden')flush();};
  window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',hidden);
  return()=>{window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',hidden);};
 },[]);
 const requestedAt=session.pendingSkip?.requestedAt;
 useEffect(()=>{
  if(requestedAt===undefined)return;
  const timer=window.setTimeout(()=>{
   const now=performance.now(),pending=current.current.pendingSkip;const next=expireKodikSkip(current.current,now);observed.current=expireKodikSkip(observed.current,now);
   if(next!==current.current){if(pending){const key=segmentKey(pending.segment);if(!retried.current.has(key)){retried.current.add(key);attempted.current.delete(key);}}current.current=next;setSession(next);}
  },Math.max(0,requestedAt+5100-performance.now()));
  return()=>window.clearTimeout(timer);
 },[requestedAt]);
 const duration=session.duration;
 const skipAllowed=(s:typeof session,at:number)=>{
  const ctx=latest.current;
  return s.confirmed&&!s.endedEvent&&!s.pendingSkip&&!resumePending()&&(!ctx.roomActive||!!(ctx.room?.room.host&&ctx.room.room.state.playing&&roomContentReady(contentEvidence.current,at)&&!roomPending.current));
 };
 const manualSegment=skipAllowed(session,performance.now())&&duration!==null&&session.checkpoint?activeSkipSegment(session.checkpoint.position,duration,verifiedSegments(times,duration)):null;
 const manualKey=manualSegment?segmentKey(manualSegment):'';
 // Отказ и уже сделанная попытка запоминаются в attempted: второй раз сам не пропускает, кнопка остаётся.
 const [,redraw]=useState(0);
 const autoSkip=!!manualSegment&&autoSkipAllowed(manualSegment,prefs,attempted.current);
 function manualSkip(segment:SkipSegment){
  const s=current.current,at=performance.now();
  if(!skipAllowed(s,at)||s.duration===null||!s.checkpoint)return;
  const active=activeSkipSegment(s.checkpoint.position,s.duration,verifiedSegments(latestTimes.current,s.duration));
  if(!active||active.kind!==segment.kind||active.start!==segment.start||active.end!==segment.end)return;
  const requested=requestKodikSkip(s,active,at,true);if(requested===s)return;
  attempted.current.add(segmentKey(active));
  current.current=requested;observed.current=requestKodikSkip(observed.current,active,at,true);setSession(requested);
  send({method:'seek',seconds:active.end});
 }
 const nextReady=(!roomActive||room?.room.host&&room.room.state.playing&&roomContentMatches(contentEvidence.current,session)&&contentEvidence.current.stable)&&canAdvance&&!resumePending()&&session.confirmed&&!session.endedEvent&&!session.pendingSkip&&!!session.checkpoint&&duration!==null&&session.checkpoint.position<duration&&remainingStorySeconds(session.checkpoint.position,duration,verifiedSegments(times,duration))<=NEXT_EPISODE_SECONDS;
 const embedUrl=new URL(source.url);embedUrl.searchParams.set('hide_selectors','true');
 useEffect(()=>{
  setTimes(null);latestTimes.current=null;if(!session.confirmed||!validVideoDuration(duration))return;
  let alive=true;let timer:number|undefined;
  const path=apiBase+'skip-times/'+source.animeId+'?episode='+source.episode+'&track='+encodeURIComponent(source.trackId)+'&duration='+duration;
  const loadTimes=(retry:boolean)=>{api.get<SkipTimesResult>(path).then(t=>{
   if(!alive)return;latestTimes.current=t;setTimes(t);
   if(retry&&t.state==='unavailable')timer=window.setTimeout(()=>loadTimes(false),5000);
  }).catch(()=>{if(alive&&retry)timer=window.setTimeout(()=>loadTimes(false),5000);});};
  loadTimes(true);
  return()=>{alive=false;if(timer!==undefined)window.clearTimeout(timer);};
 },[source.animeId,source.episode,source.trackId,apiBase,session.confirmed,duration]);
 function tvToggle(){
  if(latest.current.roomActive)return;
  const s=current.current;
  if(s.playing){if(startPending.current)stopAutoStart();send({method:'pause'});}
  else send({method:'play'});
 }
 function seekByStep(direction:-1|1){
  const s=current.current;if(latest.current.roomActive||!s.confirmed||s.duration===null||!s.checkpoint||s.pendingSkip||resumePending()||s.endedEvent)return;
  const point=tvSeekTarget(s.checkpoint.position,s.duration,direction);
  if(point!==null)send({method:'seek',seconds:point});
 }
 function togglePlay(){
  const s=current.current,method=s.playing?'pause':'play';
  if(latest.current.roomActive){
   // Как родное нажатие в плеере: без отметки «эхо», чтобы комната обработала его по своим правилам
   const v=encodeKodikCommand({method},source.origin,[source.origin]);
   if(v)frame.current?.contentWindow?.postMessage(v.message,v.targetOrigin);
   return;
  }
  if(s.playing&&startPending.current)stopAutoStart();
  setGesturePaused(s.playing);send({method});
 }
 const pressed=useRef<(e:KeyboardEvent)=>boolean>(()=>false);
 pressed.current=e=>{
  const key=playerKey(e);
  if(!key||key==='fullscreen'||tvRemote||e.defaultPrevented||keysBusy(e.target))return false;
  const stage=frame.current?.closest('.watch-stage'),active=!!stage&&(stage.contains(document.activeElement)||stage.classList.contains('watch-player-expanded'));
  if(key==='toggle'){
   // До первого запуска пробел листает страницу как обычно, если человек не в плеере
   if(spacePressesControl(e.target)||!active&&!current.current.checkpoint)return false;
   if(!e.repeat)togglePlay();
   return true;
  }
  if(!active)return false;
  if(key==='rewind'||key==='forward'){if(roomActive)return false;seekByStep(key==='rewind'?-1:1);return true;}
  const {volume,muted}=latest.current.prefs;
  if(key==='mute'){if(!e.repeat){send({method:muted?'unmute':'mute'});onPrefs({muted:!muted});}return true;}
  const next=Math.round(Math.min(1,Math.max(0,volume+(key==='louder'?.1:-.1)))*100)/100;
  if(muted&&key==='louder')send({method:'unmute'});
  send({method:'volume',volume:next});onPrefs({volume:next,...(key==='louder'?{muted:false}:{})});
  return true;
 };
 useEffect(()=>{
  let space=false;
  const down=(e:KeyboardEvent)=>{if(pressed.current(e)){e.preventDefault();if(e.code==='Space')space=true;}};
  // Кнопка под фокусом нажимается на отпускании пробела — гасим и его
  const up=(e:KeyboardEvent)=>{if(e.code==='Space'&&space){space=false;e.preventDefault();}};
  document.addEventListener('keydown',down);document.addEventListener('keyup',up);
  return()=>{document.removeEventListener('keydown',down);document.removeEventListener('keyup',up);};
 },[]);
 function retryResume(){
  if(savedPending.current)savedPending.current=retrySavedResume(savedPending.current);
  else{resumeAttempts.current=0;autoResumeSent.current=false;if(resumeOffered.current!==null)send({method:'seek',seconds:resumeOffered.current});}
  setResumeFailed(false);
 }
 function restartResume(){savedPending.current=null;setResumeFailed(false);send({method:'seek',seconds:0});}
 function advanceNext(){
  const s=current.current;if(finished.current||resumePending()||!canAdvance||!s.confirmed||!s.checkpoint||s.pendingSkip||s.endedEvent)return;
  const segments=verifiedSegments(latestTimes.current,s.duration);
  const cp=creditFinalSeconds(s.checkpoint,segments);if(!cp)return;
  const observedCp=observed.current.checkpoint?creditFinalSeconds(observed.current.checkpoint,segments):null;
  if(observedCp)observed.current={...observed.current,checkpoint:observedCp};
  finished.current=true;current.current={...s,checkpoint:cp};send({method:'pause'});latest.current.onEnd(cp,watchSample(),true);
 }
 return <div className="watch-video-stack">
  <div className="watch-preview-screen kodik-screen">
   <iframe ref={frame} src={embedUrl.href} onLoad={onFrameLoad} title="Видеоплеер" sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; picture-in-picture; fullscreen 'none'" tabIndex={tvRemote?-1:undefined} referrerPolicy="strict-origin-when-cross-origin" className="kodik-preview-frame"/>
   {fullscreen&&!tvRemote&&!roomActive&&session.confirmed&&(session.playing&&session.anchor||gesturePaused&&!session.playing)&&!resumePending()&&!session.pendingSkip&&!session.endedEvent?<button type="button" className="watch-video-gesture" aria-label={(session.playing?'Пауза':'Воспроизвести')+'; двойной щелчок — во весь экран'}
    onKeyDown={e=>{if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return;e.preventDefault();e.stopPropagation();if(!e.repeat)seekByStep(e.key==='ArrowLeft'?-1:1);}}
    onClick={e=>{clearGesture();const toggle=()=>{gestureTimer.current=undefined;if(!latest.current.roomActive)togglePlay();};if(e.detail===0){toggle();return;}if(e.detail===1)gestureTimer.current=window.setTimeout(toggle,420);}}
    onDoubleClick={e=>{e.preventDefault();clearGesture();fullscreen();}}/>:null}
   {roomActive&&room&&!room.room.state.playing&&!room.room.pause.canResume&&!room.room.waiting?.byMe?<div className="watch-room-lock" role="status"><span>{room.room.pause.requested?'Запрос отправлен':room.room.waiting?.count?'Ожидаем участников':'Общая пауза'}</span></div>:null}
   {startBlocked&&!roomActive&&!tvRemote?<button type="button" className="watch-autoplay-fallback" onClick={()=>{tryAutoStart();setStartBlocked(false);}}>▶ Воспроизвести</button>:null}
   {manualSegment&&!tvRemote?<SkipPrompt key={manualKey} kind={manualSegment.kind} auto={autoSkip} playing={session.playing} onSkip={()=>manualSkip(manualSegment)} onCancel={()=>{attempted.current.add(manualKey);redraw(v=>v+1);}}/>:null}
   {nextReady&&!tvRemote?<button type="button" className="watch-next-overlay" onClick={advanceNext}>Следующая серия →</button>:null}
  </div>
  {tvRemote?<TvPlayerControls playing={session.playing} canSeek={session.confirmed&&duration!==null&&!!session.checkpoint&&!session.pendingSkip&&!resumePending()&&!session.endedEvent} onToggle={tvToggle} onSeek={seekByStep} onNext={nextReady?advanceNext:undefined} onRetry={resumeFailed?retryResume:undefined} onRestart={resumeFailed&&savedPending.current?restartResume:undefined}/>:null}
  {roomActive&&room?.room.state.playing&&session.confirmed&&!session.playing&&!session.endedEvent?<small className="muted" role="status">Проверяем воспроизведение…</small>:null}
  {resumeFailed&&!tvRemote?<button className="btn ghost sm" onClick={retryResume}>Повторить восстановление позиции</button>:null}
  {resumeFailed&&savedPending.current&&!tvRemote?<button className="btn ghost sm" onClick={restartResume}>Начать сначала</button>:null}
  {session.confirmed&&duration!==null?<PlayerMoments animeId={source.animeId} episode={source.episode} duration={duration} position={session.checkpoint?.position??0} onSeek={point=>{if(!roomActive){savedPending.current=null;resumeOffered.current=null;setResumeFailed(false);send({method:'seek',seconds:point});}else if(room?.room.host&&(room.room.state.playing||room.room.pause.canResume))onRoomAction({position:point});}}/>:null}

 </div>;
}
export function KodikPreview({tvMode=false,animeId,episode,prefs,onPrefs,nextEpisode,onComplete,syncEnabled,controls,apiBase,localKey,onPositions,seekTarget,onSeekHandled,room,roomActive,onRoomAction,onRoomWait,onRoomRequest}:{tvMode?:boolean;localKey:string;onPositions:(items:EpisodePosition[],initial?:boolean)=>void;seekTarget:SeekTarget|null;onSeekHandled:(nonce:number)=>void;room:RoomSync|null;roomActive:boolean;onRoomAction:(p:RoomAction)=>void;onRoomWait:(waiting:boolean)=>void;onRoomRequest:()=>void;apiBase:string;animeId:number;episode:number;hasMalId:boolean;prefs:PlayerPreferences;onPrefs:(p:Partial<PlayerPreferences>)=>void;nextEpisode:number|null;syncEnabled:boolean;controls:(savedEpisode:number|null,resumeNotice:string,retryResume:()=>void)=>ReactNode;onComplete:(cp:PlaybackCheckpoint,advance:boolean,source:Source)=>void}){
 const [catalog,setCatalog]=useState<PlaybackCatalog|null>(null),[source,setSource]=useState<Source|null>(null),[track,setTrack]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const checkpoints=useRef(new Map<string,PlaybackCheckpoint>()),previous=useRef<PlaybackCheckpoint|null>(null);
 const [resumeNotice,setResumeNotice]=useState('');
 const [lastSaved,setLastSaved]=useState<number|null>(null);
 const localWrites=useRef(new Map<string,number>());
 const writes=useRef(new Map<string,{at:number;busy:boolean}>());
 const hashes=useRef(new Map<string,string>());
 const pendingWrites=useRef(new Map<string,{source:Source;checkpoint:PlaybackCheckpoint;watch?:WatchSample}>());
 const generation=useRef(0),preferredTrack=useRef(''),autoStartEpisode=useRef<number|null>(null);
 useEffect(()=>()=>{generation.current++;},[]);
 const available=(ep:number)=>catalog?.state==='available'?catalog.episodes.find(e=>e.number===ep)?.tracks??[]:[];
 const tracks=available(episode);
 async function openFor(ep:number,tr:string){
  if(!tr||!available(ep).some(t=>t.id===tr))return;
  const n=++generation.current;setBusy(true);setError('');setResumeNotice('');setSource(null);
  try{const raw=await api.get<PlaybackSource>(apiBase+'source/'+animeId+'?episode='+ep+'&track='+encodeURIComponent(tr));if(n!==generation.current)return;const resolved=safeSource(raw,animeId,ep,tr);if(resolved){
    const key=sourceKey(resolved);
    previous.current=checkpoints.current.get(key)??null;
    const hash=await hashSource(resolved.url);if(n!==generation.current)return;
    hashes.current.set(key,hash);
    const local=readLocalResume(localKey).find(v=>v.episode===ep&&v.track===tr&&v.hash===hash);
    if(!previous.current&&local)previous.current=local.checkpoint;
    if(syncEnabled){
     try{
      const saved=await api.get<{checkpoint:unknown;sourceHash:string;updatedAt?:number}>(apiBase+'resume/'+animeId+'?episode='+ep+'&track='+encodeURIComponent(tr));
      if(n!==generation.current)return;
      if(saved.sourceHash===hash){const remote=parseKodikResume(saved.checkpoint);if(remote&&(!previous.current||(!checkpoints.current.has(key)&&(saved.updatedAt??0)>(local?.updatedAt??0))))previous.current=remote;}
      else setResumeNotice('Источник изменился; сохранённая позиция не перенесена.');
     }catch(e){if(n===generation.current)setResumeNotice('Не удалось загрузить позицию аккаунта.'+(e instanceof ApiError?' HTTP '+e.status:''));}
    }
    if(n===generation.current)setSource(resolved);
   }else setError(raw.state==='disabled'?'Просмотр недоступен.':'Выбранный разрешённый источник недоступен.');}
  catch{if(n===generation.current)setError('Не удалось открыть источник.');}finally{if(n===generation.current)setBusy(false);}
 }
 // Load the authorized catalog and account preference once, then automatically
 // open the chosen episode. Keep the preference per title, without replacing episodes.
 const load=async()=>{
  const n=++generation.current;setBusy(true);setError('');setSource(null);setCatalog(null);
  try{
   const [c,saved]=await Promise.all([
    api.get<PlaybackCatalog>(apiBase+'catalog/'+animeId),
    syncEnabled?api.get<{preferredTrack:string|null;episode:number|null;positions?:EpisodePosition[]}>(apiBase+'resume/'+animeId).catch(()=>null):Promise.resolve(null)
   ]);
   if(n!==generation.current)return;
   if(saved?.preferredTrack&&!preferredTrack.current)preferredTrack.current=saved.preferredTrack;
   if(saved?.episode)setLastSaved(saved.episode);
   onPositions(saved?.positions??[],true);
   setCatalog(c);
  }catch{if(n===generation.current)setError('Не удалось загрузить каталог.');}
  finally{if(n===generation.current)setBusy(false);}
 };
 useEffect(()=>{void load();},[animeId]);
 useEffect(()=>{
  if(autoStartEpisode.current!==episode)autoStartEpisode.current=null;
  if(catalog===null)return;
  generation.current++;setSource(null);setBusy(false);setError('');setResumeNotice('');
  const savedTrack=autoStartEpisode.current===episode?undefined:readLocalResume(localKey).find(v=>v.episode===episode&&!v.complete)?.track;
  const choice=selectPreviewTrack(catalog,episode,savedTrack??preferredTrack.current);
  setTrack(choice??'');
  if(choice){preferredTrack.current=choice;void openFor(episode,choice);}
 },[catalog,episode]);
 function persist(s:Source,cp:PlaybackCheckpoint,force=false,watch?:WatchSample){
  if(!syncEnabled)return;
  const key=sourceKey(s),hash=hashes.current.get(key);
  if(!hash||(!watch&&cp.position<1))return;
  const old=writes.current.get(key),at=Date.now();
  if(old?.busy){if(force)pendingWrites.current.set(key,{source:s,checkpoint:cp,watch});return;}
  if(!force&&old&&at-old.at<30000)return;
  writes.current.set(key,{at,busy:true});
  const path=apiBase+'resume/'+animeId,body={episode:s.episode,trackId:s.trackId,season:s.season,sourceHash:hash,checkpoint:cp,watch};
  const payload=JSON.stringify(body);
  const request=force&&document.visibilityState==='hidden'&&new TextEncoder().encode(payload).length<=32768
   ?fetch(path,{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:payload,keepalive:true}).then(r=>{if(!r.ok)throw new ApiError(r.status,'Не удалось сохранить позицию');})
   :api.put(path,body);
  request
   .then(()=>setResumeNotice(''))
   .catch(()=>{setResumeNotice('Позиция пока не сохранена; повторю при просмотре.');})
   .finally(()=>{writes.current.set(key,{at,busy:false});const pending=pendingWrites.current.get(key);if(pending){pendingWrites.current.delete(key);persist(pending.source,pending.checkpoint,true,pending.watch);}});
 }
 function savePosition(s:Source,cp:PlaybackCheckpoint,force=false){
  const key=sourceKey(s),hash=hashes.current.get(key),at=Date.now();if(!hash||(!force&&at-(localWrites.current.get(key)??0)<5000))return;
  localWrites.current.set(key,at);const position={episode:s.episode,position:cp.position,duration:cp.duration,complete:cp.complete,updatedAt:at};saveLocalResume(localKey,{...position,hash,track:s.trackId,checkpoint:cp});onPositions([position]);
 }
 function remember(s:Source,cp:PlaybackCheckpoint,force=false,watch?:WatchSample){
  const key=sourceKey(s),m=checkpoints.current;const unfinished={...cp,complete:false};m.delete(key);m.set(key,unfinished);
  if(m.size>30){const oldest=m.keys().next().value;if(oldest!==undefined)m.delete(oldest);}
  savePosition(s,unfinished,force);persist(s,unfinished,force,watch);
 }
 function finish(s:Source,cp:PlaybackCheckpoint,watch?:WatchSample,manual=false){
  checkpoints.current.set(sourceKey(s),{...cp,complete:true});savePosition(s,{...cp,complete:true},true);persist(s,cp,true,watch);
  const advance=(!roomActive||room?.room.host===true&&room.room.state.playing)&&(manual||prefs.autoAdvance)&&nextEpisode!==null&&available(nextEpisode).some(t=>t.id===s.trackId);
  if(!advance&&(!roomActive||room?.room.host)&&prefs.autoAdvance&&nextEpisode!==null)setError('Следующая серия недоступна в выбранной озвучке. Выбери её вручную.');
  if(advance)autoStartEpisode.current=nextEpisode;
  else if(roomActive&&room?.room.host&&room.room.state.playing)void onRoomAction({playing:false,position:cp.duration});
  onComplete(cp,advance,s);
 }
 const show=source?.episode===episode&&source.trackId===track?source:null;
 return <div className="watch-provider">
  <div className="watch-topbar">
   <div className="watch-track">
    <Select<string> block search={tracks.length>6} label="Озвучка" placeholder={busy?'Загрузка…':'Озвучка'} value={track||null} disabled={!tracks.length||busy} options={tracks.map(t=>({value:t.id,label:t.label,hint:t.kind==='sub'?'Субтитры':'Озвучка'}))} onChange={value=>{if(value===track&&show)return;autoStartEpisode.current=null;preferredTrack.current=value;setTrack(value);void openFor(episode,value);}}/>
   </div>
   {controls(syncEnabled&&lastSaved!==null&&available(lastSaved).length?lastSaved:null,resumeNotice,()=>{if(!busy&&track)void openFor(episode,track);})}
  </div>
  <TvPlayerStage enabled={tvMode&&!roomActive} ready={!!show} returnFocus={!roomActive}>
  {show?<IframePlayer key={sourceKey(show)} source={show} previous={previous.current} prefs={prefs} onPrefs={onPrefs} onCheckpoint={(cp,force,watch)=>remember(show,cp,force,watch)} onEnd={(cp,watch,manual)=>finish(show,cp,watch,manual)} canAdvance={nextEpisode!==null&&available(nextEpisode).some(t=>t.id===show.trackId)} apiBase={apiBase} seekTarget={seekTarget} onSeekHandled={onSeekHandled} room={room} roomActive={roomActive} onRoomAction={onRoomAction} onRoomWait={onRoomWait} onRoomRequest={onRoomRequest} autoStart={autoStartEpisode.current===show.episode} onAutoStarted={()=>{if(autoStartEpisode.current===show.episode)autoStartEpisode.current=null;}}/>:<div className="watch-preview-screen"><div className="watch-preview-empty">
   <span className="watch-play-symbol" aria-hidden="true">▶</span>
   <p role="status">{busy?'Загрузка видео…':error|| (catalog?.state==='disabled'?'Просмотр отключён':catalog?.state==='unavailable'?'Видео недоступно':catalog?.state==='available'?'Серия недоступна':'Загрузка каталога…')}</p>
   {!busy&&(error||catalog?.state!=='available')?<button className="btn ghost sm" onClick={()=>track&&tracks.some(t=>t.id===track)?void openFor(episode,track):void load()}>Повторить</button>:null}
  </div></div>}
  </TvPlayerStage>
  {show&&error?<p className="err watch-player-error" role="alert">{error}</p>:null}
 </div>;
}
