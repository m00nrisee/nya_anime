import {useEffect,useRef,useState} from 'react';
import type {PlaybackCatalog} from '../../shared/playback';
import type {PlaybackSource} from '../../shared/playbackSource';
import {creditedPlayback,playbackResumePoint,type PlaybackCheckpoint} from '../../shared/playbackProgress';
import type {PlayerPreferences} from '../../shared/playerPreferences';
import {validVideoDuration,type SkipTimesResult} from '../../shared/skipTimes';
import {Select} from './ds';
import {api} from '../lib/api';
import {parseKodikResume} from '../../shared/kodikResume';
import {decodeKodikMessage,encodeKodikCommand,type KodikCommand} from '../lib/kodikMessages';
import {newKodikSession,reduceKodikSession,requestKodikSkip,restoreKodikCoverage,expireKodikSkip,acceptKodikNativeSkip,automaticKodikSegment} from '../lib/kodikSession';

type Source=Extract<PlaybackSource,{state:'available'}>;
type WatchSample={id:string;checkpoint:PlaybackCheckpoint};
function safeSource(value:PlaybackSource,animeId:number,episode:number,trackId:string):Source|null{
 if(value.state!=='available'||value.animeId!==animeId||value.episode!==episode||value.trackId!==trackId||!Number.isSafeInteger(value.season)||value.season<1)return null;
 try{const u=new URL(value.url);return u.protocol==='https:'&&u.origin===value.origin&&!u.username&&!u.password&&!u.search&&!u.hash?value:null;}catch{return null;}
}
const sourceKey=(s:Source)=>JSON.stringify([s.animeId,s.episode,s.season,s.trackId,s.url]);
async function hashSource(url:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
const clock=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
function IframePlayer({source,previous,prefs,onPrefs,onCheckpoint,onEnd,hasMalId}:{source:Source;previous:PlaybackCheckpoint|null;prefs:PlayerPreferences;onPrefs:(p:Partial<PlayerPreferences>)=>void;onCheckpoint:(cp:PlaybackCheckpoint,force?:boolean,watch?:WatchSample)=>void;onEnd:(cp:PlaybackCheckpoint,watch?:WatchSample)=>void;hasMalId:boolean}){
 const frame=useRef<HTMLIFrameElement|null>(null);
 const [session,setSession]=useState(()=>newKodikSession({episode:source.episode,season:source.season,trackId:source.trackId,singleEpisode:true}));
 const observed=useRef(newKodikSession({episode:source.episode,season:source.season,trackId:source.trackId,singleEpisode:true}));
 const [watchId]=useState(()=>crypto.randomUUID());
 const attempted=useRef(new Set<string>());
 const watchSample=():WatchSample|undefined=>observed.current.checkpoint?{id:watchId,checkpoint:observed.current.checkpoint}:undefined;
 const current=useRef(session),latest=useRef({prefs,onPrefs,onCheckpoint,onEnd});latest.current={prefs,onPrefs,onCheckpoint,onEnd};
 const restored=useRef(false),finished=useRef(false),prefsApplied=useRef(false),resumeOffered=useRef(0),autoResumeSent=useRef(false);
 const [resume,setResume]=useState(0),[times,setTimes]=useState<SkipTimesResult|null>(null);
 const latestTimes=useRef(times);latestTimes.current=times;
 function send(command:KodikCommand){
  const v=encodeKodikCommand(command,source.origin,[source.origin]);if(v)frame.current?.contentWindow?.postMessage(v.message,v.targetOrigin);
 }
 function applyPreferences(p:PlayerPreferences){
  send({method:'volume',volume:p.volume});send({method:p.muted?'mute':'unmute'});send({method:'speed',speed:Math.min(2,p.rate)});
 }
 useEffect(()=>{
  const receive=(e:MessageEvent)=>{
   const event=decodeKodikMessage(e,frame.current?.contentWindow,source.origin,[source.origin]);if(!event)return;
   const before=current.current;
   const at=performance.now(),known=latestTimes.current;
   let next=event.type==='skip'&&known?.state==='available'&&before.duration!==null&&Math.abs(known.duration-before.duration)<=.25
    ?acceptKodikNativeSkip(before,event.label,known.segments,at):reduceKodikSession(before,event,at);
   observed.current=event.type==='skip'&&known?.state==='available'&&observed.current.duration!==null&&Math.abs(known.duration-observed.current.duration)<=.25
    ?acceptKodikNativeSkip(observed.current,event.label,known.segments,at):reduceKodikSession(observed.current,event,at);
   if((before.confirmed&&!next.confirmed)||(before.duration!==null&&next.duration!==null&&Math.abs(before.duration-next.duration)>1)){
    // A new identity or montage cannot use a previously offered position.
    resumeOffered.current=0;setResume(0);autoResumeSent.current=false;restored.current=true;finished.current=false;prefsApplied.current=false;attempted.current.clear();
   }
   if(next.confirmed&&next.duration!==null&&!restored.current){
    restored.current=true;
    resumeOffered.current=playbackResumePoint(previous,next.duration);setResume(resumeOffered.current);next=restoreKodikCoverage(next,previous);
   }
   let resumed=false;
   if(next.confirmed&&next.playing&&next.duration!==null&&latest.current.prefs.autoResume&&resumeOffered.current>0&&!autoResumeSent.current){
    autoResumeSent.current=true;resumed=true;send({method:'seek',seconds:resumeOffered.current});
   }
   if(!resumed&&(!latest.current.prefs.autoResume||!resumeOffered.current)&&event.type==='time'){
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
   const now=performance.now();const next=expireKodikSkip(current.current,now);observed.current=expireKodikSkip(observed.current,now);
   if(next!==current.current){current.current=next;setSession(next);}
  },Math.max(0,requestedAt+5100-performance.now()));
  return()=>window.clearTimeout(timer);
 },[requestedAt]);
 const duration=session.duration;
 useEffect(()=>{
  setTimes(null);if(!hasMalId||!session.confirmed||!validVideoDuration(duration))return;
  let alive=true;api.get<SkipTimesResult>('/api/anime/'+source.animeId+'/skip-times?episode='+source.episode+'&duration='+duration).then(t=>{if(alive)setTimes(t);}).catch(()=>{});
  return()=>{alive=false;};
 },[source.animeId,source.episode,hasMalId,session.confirmed,duration]);
 const cp=session.checkpoint;
 return <div className="watch-video-stack">
  <div className="watch-preview-screen kodik-screen"><iframe ref={frame} src={source.url} title="Видеоплеер" sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="kodik-preview-frame"/></div>
  {resume>0&&session.confirmed&&!session.ended&&!prefs.autoResume?<div className="watch-resume"><span>Сохранённая позиция: {clock(resume)}</span><button className="btn ghost sm" onClick={()=>{const point=resumeOffered.current;if(!current.current.confirmed||current.current.duration===null||point<=0||point>=current.current.duration)return;send({method:'seek',seconds:point});}}>Продолжить</button></div>:null}
  <details className="watch-diagnostics"><summary>Сведения о воспроизведении</summary>
   <div className="watch-preview-note" role="status">{!session.confirmed?'Ожидается подтверждение серии и озвучки.':cp?'Позиция '+clock(cp.position)+' / '+clock(cp.duration)+' · зачтено '+Math.min(100,Math.floor(creditedPlayback(cp)/cp.duration*100))+'%'+(session.ended?' · завершение зафиксировано':''):'Ожидается время и длительность.'}</div>
   {cp?<progress max={100} value={Math.min(100,100*creditedPlayback(cp)/cp.duration)} aria-label="Зачтённое покрытие просмотра"/>:null}
   <div className="watch-preview-note">{times?.state==='available'?'Таймкоды OP/ED найдены. Автопропуск зависит от выбранных настроек.': 'Точные таймкоды OP/ED пока недоступны.'}</div>
  </details>
 </div>;
}
export function KodikPreview({animeId,episode,hasMalId,prefs,onPrefs,nextEpisode,onComplete,syncEnabled,onChooseEpisode}:{animeId:number;episode:number;hasMalId:boolean;prefs:PlayerPreferences;onPrefs:(p:Partial<PlayerPreferences>)=>void;nextEpisode:number|null;syncEnabled:boolean;onChooseEpisode:(episode:number)=>void;onComplete:(cp:PlaybackCheckpoint,advance:boolean,source:Source)=>void}){
 const [catalog,setCatalog]=useState<PlaybackCatalog|null>(null),[source,setSource]=useState<Source|null>(null),[track,setTrack]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const checkpoints=useRef(new Map<string,PlaybackCheckpoint>()),previous=useRef<PlaybackCheckpoint|null>(null);
 const [resumeNotice,setResumeNotice]=useState('');
 const [lastSaved,setLastSaved]=useState<number|null>(null);
 const writes=useRef(new Map<string,{at:number;busy:boolean}>());
 const hashes=useRef(new Map<string,string>());
 const pendingWrites=useRef(new Map<string,{source:Source;checkpoint:PlaybackCheckpoint;watch?:WatchSample}>());
 const generation=useRef(0),autoTarget=useRef<{episode:number;track:string}|null>(null);
 useEffect(()=>()=>{generation.current++;},[]);
 const available=(ep:number)=>catalog?.state==='available'?catalog.episodes.find(e=>e.number===ep)?.tracks??[]:[];
 const tracks=available(episode);
 async function openFor(ep:number,tr:string){
  if(!tr||!available(ep).some(t=>t.id===tr))return;
  const n=++generation.current;setBusy(true);setError('');setSource(null);
  try{const raw=await api.get<PlaybackSource>('/api/playback/preview-source/'+animeId+'?episode='+ep+'&track='+encodeURIComponent(tr));if(n!==generation.current)return;const resolved=safeSource(raw,animeId,ep,tr);if(resolved){
    const key=sourceKey(resolved);
    previous.current=checkpoints.current.get(key)??null;
    if(syncEnabled){
     try{
      const hash=await hashSource(resolved.url);
      const saved=await api.get<{checkpoint:unknown;sourceHash:string}>('/api/playback/preview-resume/'+animeId+'?episode='+ep+'&track='+encodeURIComponent(tr));
      if(n!==generation.current)return;
      if(saved.sourceHash===hash){hashes.current.set(key,hash);if(!previous.current)previous.current=parseKodikResume(saved.checkpoint);}
      else setResumeNotice('Источник изменился; сохранённая позиция не перенесена.');
     }catch{if(n===generation.current)setResumeNotice('Не удалось загрузить позицию аккаунта.');}
    }
    if(n===generation.current)setSource(resolved);
   }else setError(raw.state==='disabled'?'Локальный просмотр не разрешён в настройках.':'Выбранный разрешённый источник недоступен.');}
  catch{if(n===generation.current)setError('Не удалось открыть источник.');}finally{if(n===generation.current)setBusy(false);}
 }
 useEffect(()=>{
  generation.current++;setSource(null);setBusy(false);setError('');
  const target=autoTarget.current;autoTarget.current=null;
  const previousTrack=target?.episode===episode?target.track:track;
  if(previousTrack&&available(episode).some(t=>t.id===previousTrack)){
   setTrack(previousTrack);
   void openFor(episode,previousTrack);
  }else setTrack('');
 },[episode]);
 const load=async()=>{const n=++generation.current;setBusy(true);setError('');setSource(null);try{const c=await api.get<PlaybackCatalog>('/api/playback/preview-catalog/'+animeId);if(n===generation.current){setCatalog(c);setTrack(old=>c.state==='available'&&c.episodes.find(x=>x.number===episode)?.tracks.some(t=>t.id===old)?old:'');}}catch{if(n===generation.current)setError('Не удалось загрузить каталог. Нужен локальный аккаунт администратора.');}finally{if(n===generation.current)setBusy(false);}};
 useEffect(()=>{void load();},[]);
 useEffect(()=>{
  if(!syncEnabled||catalog?.state!=='available')return;
  let alive=true;
  api.get<{preferredTrack:string|null;episode:number|null}>('/api/playback/preview-resume/'+animeId).then(value=>{
   if(!alive)return;
   if(value.episode&&available(value.episode).length)setLastSaved(value.episode);
   if(value.preferredTrack&&available(episode).some(t=>t.id===value.preferredTrack))setTrack(old=>old||value.preferredTrack||'');
  }).catch(()=>{});
  return()=>{alive=false;};
 },[syncEnabled,animeId,catalog,episode]);
 function persist(s:Source,cp:PlaybackCheckpoint,force=false,watch?:WatchSample){
  if(!syncEnabled)return;
  const key=sourceKey(s),hash=hashes.current.get(key);
  if(!hash||(!watch&&cp.position<1))return;
  const old=writes.current.get(key),at=Date.now();
  if(old?.busy){if(force)pendingWrites.current.set(key,{source:s,checkpoint:cp,watch});return;}
  if(!force&&old&&at-old.at<30000)return;
  writes.current.set(key,{at,busy:true});
  api.put('/api/playback/preview-resume/'+animeId,{episode:s.episode,trackId:s.trackId,season:s.season,sourceHash:hash,checkpoint:cp,watch})
   .then(()=>setResumeNotice('Позиция сохранена в локальном аккаунте.'))
   .catch(()=>{setResumeNotice('Позиция пока не сохранена; повторю при просмотре.');})
   .finally(()=>{writes.current.set(key,{at,busy:false});const pending=pendingWrites.current.get(key);if(pending){pendingWrites.current.delete(key);persist(pending.source,pending.checkpoint,true,pending.watch);}});
 }
 function remember(s:Source,cp:PlaybackCheckpoint,force=false,watch?:WatchSample){
  const key=sourceKey(s),m=checkpoints.current;m.delete(key);m.set(key,cp);
  if(m.size>30){const oldest=m.keys().next().value;if(oldest!==undefined)m.delete(oldest);}
  persist(s,{...cp,complete:false},force,watch);
 }
 function finish(s:Source,cp:PlaybackCheckpoint,watch?:WatchSample){
  persist(s,cp,true,watch);
  const advance=prefs.autoAdvance&&nextEpisode!==null&&available(nextEpisode).some(t=>t.id===s.trackId);
  if(advance&&nextEpisode!==null)autoTarget.current={episode:nextEpisode,track:s.trackId};
  else if(prefs.autoAdvance&&nextEpisode!==null)setError('Следующая серия недоступна в выбранной озвучке. Выбери её вручную.');
  onComplete(cp,advance,s);
 }
 const show=source?.episode===episode&&source.trackId===track?source:null;
 return <div className="watch-provider">
  {show?<IframePlayer key={sourceKey(show)} source={show} previous={previous.current} prefs={prefs} onPrefs={onPrefs} onCheckpoint={(cp,force,watch)=>remember(show,cp,force,watch)} onEnd={(cp,watch)=>finish(show,cp,watch)} hasMalId={hasMalId}/>:<div className="watch-preview-screen"><div className="watch-preview-empty"><span className="watch-play-symbol" aria-hidden="true">▶</span><p>{busy?'Загружаем видео…':catalog?.state==='disabled'?'Источник отключён':catalog?.state==='unavailable'?'Видео недоступно':catalog?.state==='available'?(tracks.length?'Выбери озвучку':'Нет доступных озвучек'):'Загрузка каталога…'}</p>{!busy&&catalog?.state!=='available'?<button className="btn ghost sm" onClick={load}>Повторить</button>:null}</div></div>}
  <div className="watch-source-row">
   <div className="watch-track"><span className="watch-control-label">Озвучка</span>{tracks.length?<Select<string> block search={tracks.length>6} label={'Озвучка для серии '+episode} placeholder="Выбрать озвучку" value={track||null} disabled={busy} onChange={value=>{if(value===track&&show)return;setTrack(value);setError('');void openFor(episode,value);}} options={tracks.map(t=>({value:t.id,label:t.label,hint:t.kind==='sub'?'Субтитры':'Озвучка'}))}/>:<span className="muted">{catalog?.state==='available'?'Нет озвучек':'Недоступно'}</span>}</div>
   {!show&&track?<button className="btn primary" disabled={busy} onClick={()=>void openFor(episode,track)}>{busy?'Загрузка…':'Смотреть'}</button>:null}
   {syncEnabled&&lastSaved!==null&&lastSaved!==episode&&!show?<button className="btn ghost sm" onClick={()=>onChooseEpisode(lastSaved)}>Продолжить серию {lastSaved}</button>:null}
   {error?<p className="err watch-source-error" role="alert">{error}</p>:null}
  </div>
  <details className="watch-diagnostics"><summary>Источник видео</summary><div className="row" style={{gap:8,flexWrap:'wrap'}}><button className="btn ghost sm" disabled={busy} onClick={load}>Обновить озвучки</button>{show?<button className="btn ghost sm" onClick={()=>setSource(null)}>Закрыть видео</button>:null}</div>{syncEnabled&&resumeNotice?<p className="watch-preview-note" role="status">{resumeNotice}</p>:null}</details>
 </div>;
}
