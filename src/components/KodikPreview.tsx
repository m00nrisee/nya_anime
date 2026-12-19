import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Select} from './ds';
import {selectPreviewTrack} from '../lib/watchPreview';
import type {PlaybackCatalog} from '../../shared/playback';
import type {PlaybackSource} from '../../shared/playbackSource';
import {creditFinalSeconds,remainingStorySeconds,NEXT_EPISODE_SECONDS,playbackResumePoint,type PlaybackCheckpoint} from '../../shared/playbackProgress';
import type {PlayerPreferences} from '../../shared/playerPreferences';
import {validVideoDuration,type SkipTimesResult,type SkipSegment} from '../../shared/skipTimes';
import {api,ApiError} from '../lib/api';
import {parseKodikResume} from '../../shared/kodikResume';
import {decodeKodikMessage,encodeKodikCommand,type KodikCommand} from '../lib/kodikMessages';
import {newKodikSession,reduceKodikSession,requestKodikSkip,restoreKodikCoverage,expireKodikSkip,acceptKodikNativeSkip,automaticKodikSegment} from '../lib/kodikSession';

type Source=Extract<PlaybackSource,{state:'available'}>;
type WatchSample={id:string;checkpoint:PlaybackCheckpoint};
function safeSource(value:PlaybackSource,animeId:number,episode:number,trackId:string):Source|null{
 if(value.state!=='available'||value.animeId!==animeId||value.episode!==episode||value.trackId!==trackId||!Number.isSafeInteger(value.season)||value.season<1)return null;
 try{const u=new URL(value.url);return u.protocol==='https:'&&u.origin===value.origin&&u.origin!==window.location.origin&&!u.username&&!u.password&&!u.search&&!u.hash?value:null;}catch{return null;}
}
const sourceKey=(s:Source)=>JSON.stringify([s.animeId,s.episode,s.season,s.trackId,s.url]);
async function hashSource(url:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
const verifiedSegments=(times:SkipTimesResult|null,duration:number|null):readonly SkipSegment[]=>times?.state==='available'&&duration!==null&&Math.abs(times.duration-duration)<=.25?times.segments:[];
const clock=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
function IframePlayer({source,previous,prefs,onPrefs,onCheckpoint,onEnd,canAdvance,autoStart,apiBase,onAutoStarted}:{source:Source;previous:PlaybackCheckpoint|null;prefs:PlayerPreferences;onPrefs:(p:Partial<PlayerPreferences>)=>void;onCheckpoint:(cp:PlaybackCheckpoint,force?:boolean,watch?:WatchSample)=>void;onEnd:(cp:PlaybackCheckpoint,watch?:WatchSample,manual?:boolean)=>void;canAdvance:boolean;autoStart:boolean;apiBase:string;onAutoStarted:()=>void}){
 const frame=useRef<HTMLIFrameElement|null>(null);
 const [session,setSession]=useState(()=>newKodikSession({episode:source.episode,season:source.season,trackId:source.trackId,singleEpisode:true}));
 const observed=useRef(newKodikSession({episode:source.episode,season:source.season,trackId:source.trackId,singleEpisode:true}));
 const [startOnLoad]=useState(autoStart);
 const startPending=useRef(startOnLoad);
 const startTimers=useRef<number[]>([]);
 const [startBlocked,setStartBlocked]=useState(false);
 const [watchId]=useState(()=>crypto.randomUUID());
 const attempted=useRef(new Set<string>());
 const retried=useRef(new Set<string>());
 const resumeSentAt=useRef(0);
 const watchSample=():WatchSample|undefined=>observed.current.checkpoint?{id:watchId,checkpoint:observed.current.checkpoint}:undefined;
 const current=useRef(session),latest=useRef({prefs,onPrefs,onCheckpoint,onEnd});latest.current={prefs,onPrefs,onCheckpoint,onEnd};
 const restored=useRef(false),finished=useRef(false),prefsApplied=useRef(false),resumeOffered=useRef(0),autoResumeSent=useRef(false);
 const [resume,setResume]=useState(0),[times,setTimes]=useState<SkipTimesResult|null>(null);
 const latestTimes=useRef(times);latestTimes.current=times;
 function send(command:KodikCommand){
  const v=encodeKodikCommand(command,source.origin,[source.origin]);if(v)frame.current?.contentWindow?.postMessage(v.message,v.targetOrigin);
 }
 function stopAutoStart(){
  startPending.current=false;
  for(const timer of startTimers.current)window.clearTimeout(timer);
  startTimers.current=[];setStartBlocked(false);onAutoStarted();
 }
 function tryAutoStart(){
  if(!startPending.current)return;
  send({method:'play'});
 }
 function onFrameLoad(){
  if(!startPending.current)return;
  for(const timer of startTimers.current)window.clearTimeout(timer);
  tryAutoStart();
  startTimers.current=[window.setTimeout(tryAutoStart,700),window.setTimeout(tryAutoStart,1800),window.setTimeout(()=>{if(startPending.current)setStartBlocked(true);},4000)];
 }
 useEffect(()=>()=>{for(const timer of startTimers.current)window.clearTimeout(timer);},[]);
 function applyPreferences(p:PlayerPreferences){
  send({method:'volume',volume:p.volume});send({method:p.muted?'mute':'unmute'});send({method:'speed',speed:Math.min(2,p.rate)});
 }
 useEffect(()=>{
  const receive=(e:MessageEvent)=>{
   const event=decodeKodikMessage(e,frame.current?.contentWindow,source.origin,[source.origin]);if(!event)return;
   if(startPending.current&&(event.type==='started'||event.type==='play'||(event.type==='time'&&event.seconds>0)))stopAutoStart();
   const before=current.current;
   const at=performance.now(),known=latestTimes.current;
   let next=event.type==='skip'&&known?.state==='available'&&before.duration!==null&&Math.abs(known.duration-before.duration)<=.25
    ?acceptKodikNativeSkip(before,event.label,known.segments,at):reduceKodikSession(before,event,at);
   observed.current=event.type==='skip'&&known?.state==='available'&&observed.current.duration!==null&&Math.abs(known.duration-observed.current.duration)<=.25
    ?acceptKodikNativeSkip(observed.current,event.label,known.segments,at):reduceKodikSession(observed.current,event,at);
   if((before.confirmed&&!next.confirmed)||(before.duration!==null&&next.duration!==null&&Math.abs(before.duration-next.duration)>1)){
    // A new identity or montage cannot use a previously offered position.
    resumeOffered.current=0;setResume(0);autoResumeSent.current=false;restored.current=true;finished.current=false;prefsApplied.current=false;attempted.current.clear();retried.current.clear();resumeSentAt.current=0;
   }
   if(next.confirmed&&next.duration!==null&&!restored.current){
    restored.current=true;
    resumeOffered.current=playbackResumePoint(previous,next.duration);setResume(resumeOffered.current);next=restoreKodikCoverage(next,previous);
   }
   let resumed=false;
   if(next.confirmed&&next.playing&&next.duration!==null&&latest.current.prefs.autoResume&&resumeOffered.current>0&&!autoResumeSent.current){
    autoResumeSent.current=true;resumeSentAt.current=at;resumed=true;send({method:'seek',seconds:resumeOffered.current});
   }
   if(!resumed&&(!latest.current.prefs.autoResume||!resumeOffered.current||(autoResumeSent.current&&at-resumeSentAt.current>5000))&&event.type==='time'){
    const candidate=automaticKodikSegment(next,known?.state==='available'?known:null,latest.current.prefs,attempted.current);
    if(candidate){
     const requested=requestKodikSkip(next,candidate.segment,at);
     if(requested!==next){attempted.current.add(candidate.key);next=requested;observed.current=requestKodikSkip(observed.current,candidate.segment,at);send({method:'seek',seconds:candidate.segment.end});}
    }
   }
   current.current=next;setSession(next);
   if(event.type==='episode'&&next.confirmed&&!prefsApplied.current){prefsApplied.current=true;applyPreferences(latest.current.prefs);}
   if(next.confirmed&&event.type==='volume')latest.current.onPrefs({volume:event.volume,muted:event.muted});
   if(next.confirmed&&event.type==='speed')latest.current.onPrefs({rate:event.speed});
   if(next.confirmed&&next.checkpoint){
    // Loading an iframe at zero must not erase an incomplete saved position before the user decides to resume.
    if(resumeOffered.current&&next.checkpoint.position>=resumeOffered.current){resumeOffered.current=0;setResume(0);}
    latest.current.onCheckpoint(resumeOffered.current&&!next.checkpoint.complete?{...next.checkpoint,position:resumeOffered.current}:next.checkpoint,event.type==='pause',watchSample());
   }
   if(next.endedEvent&&next.checkpoint&&!finished.current){finished.current=true;latest.current.onEnd(next.checkpoint,watchSample());}
  };
  window.addEventListener('message',receive);return()=>{window.removeEventListener('message',receive);const cp=current.current.checkpoint;if(current.current.confirmed&&cp&&!finished.current)latest.current.onCheckpoint(cp,true,watchSample());};
 },[source.origin]);
 const requestedAt=session.pendingSkip?.requestedAt;
 useEffect(()=>{
  if(requestedAt===undefined)return;
  const timer=window.setTimeout(()=>{
   const now=performance.now(),pending=current.current.pendingSkip;const next=expireKodikSkip(current.current,now);observed.current=expireKodikSkip(observed.current,now);
   if(next!==current.current){if(pending){const key=pending.segment.kind+':'+pending.segment.start+':'+pending.segment.end;if(!retried.current.has(key)){retried.current.add(key);attempted.current.delete(key);}}current.current=next;setSession(next);}
  },Math.max(0,requestedAt+5100-performance.now()));
  return()=>window.clearTimeout(timer);
 },[requestedAt]);
 const duration=session.duration;
 const nextReady=canAdvance&&session.confirmed&&!session.endedEvent&&!session.pendingSkip&&!!session.checkpoint&&duration!==null&&session.checkpoint.position<duration&&remainingStorySeconds(session.checkpoint.position,duration,verifiedSegments(times,duration))<=NEXT_EPISODE_SECONDS;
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
 return <div className="watch-video-stack">
  <div className="watch-preview-screen kodik-screen">
   <iframe ref={frame} src={embedUrl.href} onLoad={onFrameLoad} title="Видеоплеер" sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; fullscreen 'none'; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" className="kodik-preview-frame"/>
   {startBlocked?<button type="button" className="watch-autoplay-fallback" onClick={()=>{tryAutoStart();setStartBlocked(false);}}>▶ Воспроизвести</button>:null}
   {nextReady?<button type="button" className="watch-next-overlay" onClick={()=>{
    const s=current.current;if(finished.current||!canAdvance||!s.confirmed||!s.checkpoint||s.pendingSkip||s.endedEvent)return;
    const segments=verifiedSegments(latestTimes.current,s.duration);
    const cp=creditFinalSeconds(s.checkpoint,segments);if(!cp)return;
    const observedCp=observed.current.checkpoint?creditFinalSeconds(observed.current.checkpoint,segments):null;
    if(observedCp)observed.current={...observed.current,checkpoint:observedCp};
    finished.current=true;current.current={...s,checkpoint:cp};send({method:'pause'});latest.current.onEnd(cp,watchSample(),true);
   }}>Следующая серия →</button>:null}
  </div>
  {resume>0&&session.confirmed&&!session.ended&&!prefs.autoResume?<div className="watch-resume"><span>Сохранённая позиция: {clock(resume)}</span><button className="btn ghost sm" onClick={()=>{const point=resumeOffered.current;if(!current.current.confirmed||current.current.duration===null||point<=0||point>=current.current.duration)return;send({method:'seek',seconds:point});}}>Продолжить</button></div>:null}

 </div>;
}
export function KodikPreview({animeId,episode,prefs,onPrefs,nextEpisode,onComplete,syncEnabled,controls,apiBase}:{apiBase:string;animeId:number;episode:number;hasMalId:boolean;prefs:PlayerPreferences;onPrefs:(p:Partial<PlayerPreferences>)=>void;nextEpisode:number|null;syncEnabled:boolean;controls:(savedEpisode:number|null,resumeNotice:string,retryResume:()=>void)=>ReactNode;onComplete:(cp:PlaybackCheckpoint,advance:boolean,source:Source)=>void}){
 const [catalog,setCatalog]=useState<PlaybackCatalog|null>(null),[source,setSource]=useState<Source|null>(null),[track,setTrack]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const checkpoints=useRef(new Map<string,PlaybackCheckpoint>()),previous=useRef<PlaybackCheckpoint|null>(null);
 const [resumeNotice,setResumeNotice]=useState('');
 const [lastSaved,setLastSaved]=useState<number|null>(null);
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
    if(syncEnabled){
     try{
      const hash=await hashSource(resolved.url);
      const saved=await api.get<{checkpoint:unknown;sourceHash:string}>(apiBase+'resume/'+animeId+'?episode='+ep+'&track='+encodeURIComponent(tr));
      if(n!==generation.current)return;
      if(saved.sourceHash===hash){hashes.current.set(key,hash);if(!previous.current)previous.current=parseKodikResume(saved.checkpoint);}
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
    syncEnabled?api.get<{preferredTrack:string|null;episode:number|null}>(apiBase+'resume/'+animeId).catch(()=>null):Promise.resolve(null)
   ]);
   if(n!==generation.current)return;
   if(saved?.preferredTrack&&!preferredTrack.current)preferredTrack.current=saved.preferredTrack;
   if(saved?.episode)setLastSaved(saved.episode);
   setCatalog(c);
  }catch{if(n===generation.current)setError('Не удалось загрузить каталог.');}
  finally{if(n===generation.current)setBusy(false);}
 };
 useEffect(()=>{void load();},[animeId]);
 useEffect(()=>{
  if(autoStartEpisode.current!==episode)autoStartEpisode.current=null;
  if(catalog===null)return;
  generation.current++;setSource(null);setBusy(false);setError('');setResumeNotice('');
  const choice=selectPreviewTrack(catalog,episode,preferredTrack.current);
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
  api.put(apiBase+'resume/'+animeId,{episode:s.episode,trackId:s.trackId,season:s.season,sourceHash:hash,checkpoint:cp,watch})
   .then(()=>setResumeNotice(''))
   .catch(()=>{setResumeNotice('Позиция пока не сохранена; повторю при просмотре.');})
   .finally(()=>{writes.current.set(key,{at,busy:false});const pending=pendingWrites.current.get(key);if(pending){pendingWrites.current.delete(key);persist(pending.source,pending.checkpoint,true,pending.watch);}});
 }
 function remember(s:Source,cp:PlaybackCheckpoint,force=false,watch?:WatchSample){
  const key=sourceKey(s),m=checkpoints.current;m.delete(key);m.set(key,cp);
  if(m.size>30){const oldest=m.keys().next().value;if(oldest!==undefined)m.delete(oldest);}
  persist(s,{...cp,complete:false},force,watch);
 }
 function finish(s:Source,cp:PlaybackCheckpoint,watch?:WatchSample,manual=false){
  persist(s,cp,true,watch);
  const advance=(manual||prefs.autoAdvance)&&nextEpisode!==null&&available(nextEpisode).some(t=>t.id===s.trackId);
  if(!advance&&prefs.autoAdvance&&nextEpisode!==null)setError('Следующая серия недоступна в выбранной озвучке. Выбери её вручную.');
  if(advance)autoStartEpisode.current=nextEpisode;
  onComplete(cp,advance,s);
 }
 const show=source?.episode===episode&&source.trackId===track?source:null;
 const stage=useRef<HTMLDivElement>(null);
 const [full,setFull]=useState(false),[fullError,setFullError]=useState(false);
 useEffect(()=>{const change=()=>setFull(document.fullscreenElement===stage.current);document.addEventListener('fullscreenchange',change);return()=>document.removeEventListener('fullscreenchange',change);},[]);

 async function toggleFullscreen(){try{setFullError(false);if(document.fullscreenElement===stage.current)await document.exitFullscreen();else if(stage.current?.requestFullscreen)await stage.current.requestFullscreen();else setFullError(true);}catch{setFullError(true);}}

 return <div className="watch-provider">
  <div className="watch-topbar">
   <div className="watch-track">
    <Select<string> block search={tracks.length>6} label="Озвучка" placeholder={busy?'Загрузка…':'Озвучка'} value={track||null} disabled={!tracks.length||busy} options={tracks.map(t=>({value:t.id,label:t.label,hint:t.kind==='sub'?'Субтитры':'Озвучка'}))} onChange={value=>{if(value===track&&show)return;autoStartEpisode.current=null;preferredTrack.current=value;setTrack(value);void openFor(episode,value);}}/>
   </div>
   {controls(syncEnabled&&lastSaved!==null&&available(lastSaved).length?lastSaved:null,resumeNotice,()=>{if(!busy&&track)void openFor(episode,track);})}
  </div>
  <div ref={stage} className="watch-stage">
  {show?<IframePlayer key={sourceKey(show)} source={show} previous={previous.current} prefs={prefs} onPrefs={onPrefs} onCheckpoint={(cp,force,watch)=>remember(show,cp,force,watch)} onEnd={(cp,watch,manual)=>finish(show,cp,watch,manual)} canAdvance={nextEpisode!==null&&available(nextEpisode).some(t=>t.id===show.trackId)} apiBase={apiBase} autoStart={autoStartEpisode.current===show.episode} onAutoStarted={()=>{if(autoStartEpisode.current===show.episode)autoStartEpisode.current=null;}}/>:<div className="watch-preview-screen"><div className="watch-preview-empty">
   <span className="watch-play-symbol" aria-hidden="true">▶</span>
   <p role="status">{busy?'Загрузка видео…':error|| (catalog?.state==='disabled'?'Просмотр отключён':catalog?.state==='unavailable'?'Видео недоступно':catalog?.state==='available'?'Серия недоступна':'Загрузка каталога…')}</p>
   {!busy&&(error||catalog?.state!=='available')?<button className="btn ghost sm" onClick={()=>track&&tracks.some(t=>t.id===track)?void openFor(episode,track):void load()}>Повторить</button>:null}
  </div></div>}
  {(show||full)?<button type="button" className="watch-fullscreen-toggle" aria-label={full?'Выйти из полноэкранного режима':'На весь экран'} title={full?'Выйти из полноэкранного режима':'На весь экран'} onClick={()=>void toggleFullscreen()}>{full?'×':'⛶'}</button>:null}
  {fullError?<span className="watch-fullscreen-error" role="status">Полноэкранный режим недоступен в этом браузере</span>:null}
  </div>
  {show&&error?<p className="err watch-player-error" role="alert">{error}</p>:null}
 </div>;
}
