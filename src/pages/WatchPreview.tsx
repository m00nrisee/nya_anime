import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { AnimeFull, Entry } from '../../shared/types';
import { EPISODE_DETAILS_PAGE_SIZE, type EpisodeDetails } from '../../shared/playback';
import { loadPlayerPreferences, normalizePlayerPreferences, savePlayerPreferences, type PlayerPreferences } from '../../shared/playerPreferences';
import { creditCompleted, creditGuideRange, type EpisodeCredit } from '../../shared/episodeCredit';
import { adjacentEpisode, type EpisodeStep, type WatchMarkers, type SkipKind } from '../../shared/watchNavigation';
import { type PlaybackCheckpoint, type PlayedRange } from '../../shared/playbackProgress';
import { Checkbox, Toggle } from '../components/ds';
import {CompactTitle,useCompactTitle} from '../components/CompactTitle';
import { KodikPreview } from '../components/KodikPreview';
import { tvModeFromSearch } from '../lib/tvPlayerRemote';
import { Ambient, ErrorBox, I, Modal, Poster, Skeleton, useLoad } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { airedEpisodes, chooseEpisode, episodeWindow, countCreditedEpisodes, mergeEpisodeMarks, newerEpisodeMark, acknowledgeEpisodeMark, nextEpisodeMarkWrite, creditRetryDelay, type EpisodeMarkChange, type WatchProgress } from '../lib/watchPreview';
import {useAuth} from '../lib/auth';
import {latestEpisodePositions,partialPercent,readLocalResume,readSeek,urlSeek,roomCode,type EpisodePosition,type SeekTarget} from '../lib/playerContinuity';
import {usePlayerRoom,type PlayerRoomControl} from '../lib/playerRoom';
import {parseTimecode} from '../../shared/communityPlus';
import {selectCommentPlayback} from '../lib/commentPlayback';
import './watchPreview.css';

type ProgressClaim={episode:number;kind:'played';duration:number;position:number;played:PlayedRange[];approvedSkips:PlayedRange[];tailSkipped?:PlayedRange;ended:true;trackId:string;season:number}|{episode:number;kind:SkipKind;explicit:true};
type QueuedClaim=ProgressClaim&{markRevision:number};
export type AnimeResponse = { anime: AnimeFull; entry: Entry | null; progress?: WatchProgress[] };

export default function WatchPreview() {
  const { id } = useParams();
  const [query] = useSearchParams();
  const r = useLoad(() => api.get<AnimeResponse>('/api/anime/' + encodeURIComponent(id!)), [id]);
  if (r.error) return <main className="wrap"><ErrorBox text={r.error} retry={r.reload} /></main>;
  if (!r.data || (r.loading && r.data.anime.url !== id && String(r.data.anime.id) !== id))
    return <main className="wrap" style={{ paddingTop: 32 }}><Skeleton h={420} r={20} /></main>;
  return <Preview key={r.data.anime.id + ':' + (query.get('episode') ?? '')} data={r.data} requested={query.get('episode')} />;
}

export function Preview({ data, requested, embedded=false,onSynced,publicMode=false,accountAllowed=true,roomContext }: { data: AnimeResponse; requested: string | null; embedded?:boolean;onSynced?:()=>void;publicMode?:boolean;accountAllowed?:boolean;roomContext?:PlayerRoomControl }) {
  const [query] = useSearchParams();
  const tvMode = tvModeFromSearch(query.toString());
  const apiBase='/api/playback/'+(import.meta.env.DEV&&!publicMode?'preview-':'public-');
  const { anime, entry } = data;
  const count = airedEpisodes(anime);
  const watched = Math.min(count, Math.max(0, entry?.episode ?? 0));
  const {user}=useAuth();
  const localKey='nya.kodik.resume.v2:'+String(user?.id??'guest')+':'+anime.id;
  const [positions,setPositions]=useState(()=>latestEpisodePositions(readLocalResume(localKey)));
  const initialSeek=useRef(urlSeek(window.location.search,count));
  const nonce=useRef(0),userSelected=useRef(!!initialSeek.current||!!requested);
  const [target,setTarget]=useState<SeekTarget|null>(()=>initialSeek.current?{...initialSeek.current,nonce:++nonce.current}:null);
  const [selected, setSelected] = useState(() => {
    const p=Array.from(positions.values()).filter(x=>!x.complete&&x.position>0&&x.position<x.duration-1&&x.episode>watched&&x.episode<=count).sort((a,b)=>b.updatedAt-a.updatedAt)[0];
    return chooseEpisode(count,watched,data.progress??[],initialSeek.current?String(initialSeek.current.episode):requested??(p?String(p.episode):null));
  });
  const [urlRoom,setRoom]=useState(()=>roomCode(window.location.search));
  const room=roomContext?.sync?.room.code??urlRoom;
  const ownRoom=usePlayerRoom(roomContext?null:room,anime.id);
  const roomControl=roomContext??ownRoom;
  const roomState=roomControl.sync?.room;
  const commentEpisode=roomState?.state.episode??selected;
  useEffect(()=>selectCommentPlayback(anime.id,commentEpisode),[anime.id,commentEpisode]);
  const roomGuest=!!room&&(!roomState?.host||(!roomState.state.playing&&!roomState.pause.canResume));
  useEffect(()=>{const ep=roomState?.state.episode;if(ep&&ep<=count){userSelected.current=true;setSelected(ep);setPageAnchor(ep);setTarget(null);}},[roomState?.state.episode,count]);
  function leaveRoom(){
   const u=new URL(window.location.href);u.searchParams.delete('room');u.searchParams.delete('ep');u.searchParams.delete('t');
   history.replaceState(history.state,'',u.pathname+u.search+u.hash);setRoom(null);setTarget(null);
  }
  useEffect(()=>{
   const seek=(e:Event)=>{const v=readSeek((e as CustomEvent).detail,count);if(!v||room)return;userSelected.current=true;setSelected(v.episode);setPageAnchor(v.episode);setTarget({...v,nonce:++nonce.current});};
   window.addEventListener('nya:seek',seek);return()=>window.removeEventListener('nya:seek',seek);
  },[count,room]);
  function updatePositions(items:EpisodePosition[],initial=false){
   setPositions(old=>latestEpisodePositions([...old.values(),...items]));
   if(initial&&!userSelected.current&&!room){
    const p=Array.from(latestEpisodePositions([...positions.values(),...items]).values()).filter(x=>!x.complete&&x.position>0&&x.position<x.duration-1&&x.episode>watched&&x.episode<=count).sort((a,b)=>b.updatedAt-a.updatedAt)[0];
    if(p){setSelected(p.episode);setPageAnchor(p.episode);}
   }
  }
  const [pageAnchor, setPageAnchor] = useState<number | null>(selected);
  const [jump,setJump]=useState('');
  const [roomSeek,setRoomSeek]=useState('');
  const markersRequest = useLoad(() => api.get<WatchMarkers>(`/api/anime/${anime.id}/watch-markers`), [anime.id]);
  const markings = markersRequest.data?.animeId === anime.id ? markersRequest.data : null;
  const marks = (markings?.markers ?? []).filter(m => m.ep <= count);
  const markerByEpisode = new Map(marks.map(m => [m.ep,m.kind]));
  const [prefs,setPrefs] = useState(() => ({...loadPlayerPreferences(browserStorage()),autoResume:true}));
  const {skipFillers,autoAdvance,theater} = prefs;
  function changePrefs(patch:Partial<PlayerPreferences>) {
    setPrefs(old => normalizePlayerPreferences({...old,...patch}));
  }
  useEffect(() => { savePlayerPreferences(browserStorage(),prefs); },[prefs]);
  const [manualMarks,setManualMarks]=useState<Record<number,boolean>>({});
  const [markBusy,setMarkBusy]=useState<number|null>(null);
  const [pendingMarks,setPendingMarks]=useState<Record<number,EpisodeMarkChange>>({});
  const [markError,setMarkError]=useState('');
  const latestMarks=useRef(new Map<number,EpisodeMarkChange>());
  const touchedMarks=useRef(new Set<number>());
  const markRevision=useRef(0);
  const [settingsOpen,setSettingsOpen]=useState(false);
  useEffect(()=>{
    if(!settingsOpen)return;
    const outside=(e:PointerEvent)=>{if(e.target instanceof Element&&!e.target.closest('.watch-settings-anchor'))setSettingsOpen(false);};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setSettingsOpen(false);};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[settingsOpen]);
  const [credits,setCredits] = useState<EpisodeCredit[]>([]);
  const [syncPreference,setSyncEnabled]=useState(embedded);
  const syncEnabled=accountAllowed&&syncPreference;
  const [queue,setQueue]=useState<QueuedClaim[]>([]);
  const [syncError,setSyncError]=useState('');
  const creditFails=useRef(0),retryIn=useRef<number|null>(null);
  
  const [syncedEpisode,setSyncedEpisode]=useState(watched);
  const [accountHistory,setAccountHistory]=useState<Map<number,EpisodeCredit['kind']>>(()=>new Map());
  const [historyWarning,setHistoryWarning]=useState('');
  const [historyAttempt,setHistoryAttempt]=useState(0);
  useEffect(()=>{
    if(!syncEnabled)return;
    let alive=true;
    api.get<{contiguous:number;episodes:[number,EpisodeCredit['kind']][];marks:[number,boolean][]}>(`${apiBase}progress/${anime.id}`)
      .then(r=>{if(alive){setAccountHistory(new Map(r.episodes));setManualMarks(old=>mergeEpisodeMarks(r.marks??[],old,touchedMarks.current));setSyncedEpisode(old=>Math.max(old,r.contiguous));setHistoryWarning('');}})
      .catch(e=>{if(alive)setHistoryWarning('Не удалось загрузить отметки серий.'+(e instanceof ApiError?' HTTP '+e.status:''));});
    return()=>{alive=false;};
  },[syncEnabled,anime.id,historyAttempt]);
  const inFlight=useRef(false);
  function enqueue(claims:ProgressClaim[]){
    if(!syncEnabled||!claims.length)return;
    const queued=claims.map(c=>({...c,markRevision:latestMarks.current.get(c.episode)?.revision??0}));
    setQueue(old=>[...old,...queued]);
  }
  // The eye is independent of failed automatic credits. Only actual requests share a lock.
  useEffect(()=>{
    const next=nextEpisodeMarkWrite(pendingMarks,syncEnabled,!!markError,inFlight.current);
    if(!next)return;
    const [ep,change]=next;
    inFlight.current=true;setMarkBusy(ep);
    api.put<{ok:boolean;contiguous?:number}>(apiBase+'mark/'+anime.id,{episode:ep,watched:change.value})
      .then(r=>{
        if(r?.ok!==true)throw new Error('Отметка не подтверждена');
        if(r.contiguous!==undefined)setSyncedEpisode(r.contiguous);
        setPendingMarks(old=>acknowledgeEpisodeMark(old,ep,change.revision));
        onSynced?.();
      })
      .catch(e=>{
        if(latestMarks.current.get(ep)?.revision===change.revision)setMarkError('Отметки пока только в этой вкладке.'+(e instanceof ApiError?' HTTP '+e.status:''));
      })
      .finally(()=>{inFlight.current=false;setMarkBusy(null);});
  },[syncEnabled,pendingMarks,markError,anime.id,queue,syncError,markBusy]);
  useEffect(()=>{
    if(!syncEnabled||!queue.length||syncError||inFlight.current||markBusy!==null||(!markError&&Object.keys(pendingMarks).length>0))return;
    inFlight.current=true;
    const {markRevision:atClaim,...claim}=queue[0];
    api.post<{state:'saved';changed:boolean;contiguous:number;kind:EpisodeCredit['kind']|null}>(`${apiBase}progress/${anime.id}`,claim)
      .then(result=>{
        if(result.state!=='saved')throw new Error('Сохранение не подтверждено');
        setSyncedEpisode(result.contiguous);
        if(result.kind){const kind=result.kind;setAccountHistory(old=>new Map(old).set(claim.episode,kind));}
        onSynced?.();
        // A late retry of a credit must not erase a manual change made after it was queued.
        touchedMarks.current.add(claim.episode);
        const newer=newerEpisodeMark(latestMarks.current.get(claim.episode),atClaim);
        if(newer){
          setPendingMarks(old=>({...old,[claim.episode]:newer}));
          setMarkError('');
        }else{
          latestMarks.current.delete(claim.episode);
          setManualMarks(old=>{const next={...old};delete next[claim.episode];return next;});
          setPendingMarks(old=>{const next={...old};delete next[claim.episode];return next;});
        }
        inFlight.current=false;creditFails.current=0;
        setQueue(old=>old.slice(1));
      })
      .catch(e=>{
        inFlight.current=false;
        retryIn.current=creditRetryDelay(e instanceof ApiError?e.status:null,creditFails.current++);
        // Отклонённый зачёт не держит в очереди следующие серии
        if(retryIn.current===null){creditFails.current=0;setQueue(old=>old.slice(1));}
        else setSyncError(e instanceof Error?e.message:'Не удалось сохранить серию');
      });
  },[syncEnabled,queue,syncError,anime.id,markBusy,pendingMarks,markError]);
  
  useEffect(()=>{
    if(!syncError||retryIn.current===null)return;
    const timer=window.setTimeout(()=>setSyncError(''),retryIn.current);return()=>window.clearTimeout(timer);
  },[syncError]);
  useEffect(()=>{
    if(!markError)return;
    const timer=window.setTimeout(()=>setMarkError(''),15000);return()=>window.clearTimeout(timer);
  },[markError]);
  const creditedSet=new Set(credits.map(e=>e.episode));
  const displayedHistory=new Map(accountHistory);
  for(const c of credits) if(displayedHistory.get(c.episode)!=='played')displayedHistory.set(c.episode,c.kind);
  const contiguous=Math.max(watched,syncedEpisode);
  const isDone=(ep:number)=>manualMarks[ep]??(ep<=contiguous||displayedHistory.has(ep));
  const doneCount=countCreditedEpisodes(count,contiguous,displayedHistory.keys())+Object.entries(manualMarks).reduce((n,[key,value])=>{const ep=Number(key);if(ep<1||ep>count)return n;const was=ep<=contiguous||displayedHistory.has(ep);return n+Number(value)-Number(was);},0);
  function markEpisode(ep:number){
    if(!Number.isSafeInteger(ep)||ep<1||ep>count)return;
    const change={value:!isDone(ep),revision:++markRevision.current};
    latestMarks.current.set(ep,change);touchedMarks.current.add(ep);
    setManualMarks(old=>({...old,[ep]:change.value}));
    setPendingMarks(old=>({...old,[ep]:change}));
    setMarkError('');
  }
  /** Отметка сохраняется отдельно от зачёта времени: если зачёт сорвётся, серия всё равно останется просмотренной. */
  function markWatched(ep:number){if(!isDone(ep))markEpisode(ep);}
  function creditRange(from:number,to:number) {
    setCredits(old=>creditGuideRange(old,count,watched,from,to,marks,anime.durationMin?anime.durationMin*60:null));
    const skipped=creditGuideRange([],count,watched,from,to,marks,null).filter(e=>e.kind!=='played'&&!creditedSet.has(e.episode));
    enqueue(skipped.flatMap<ProgressClaim>(e=>e.kind==='played'?[]:[{episode:e.episode,kind:e.kind,explicit:true}]));
  }
  function recordCompletion(cp:PlaybackCheckpoint,episode=selected,terminal=false) {
    if((terminal||cp.complete)&&episode!==null)setCredits(old=>old.some(e=>e.episode===episode&&e.kind==='played')?old:creditCompleted(old,episode,watched,cp.duration));
  }
  const next = adjacentEpisode(count, selected, 1, marks, skipFillers);
  const previous = adjacentEpisode(count, selected, -1, marks, skipFillers);
  const currentKind = selected === null ? undefined : markerByEpisode.get(selected);
  
  const page = episodeWindow(count, pageAnchor,EPISODE_DETAILS_PAGE_SIZE);
  const metadataPage=Math.floor(Math.max(0,page.start-1)/EPISODE_DETAILS_PAGE_SIZE)+1;
  const meta=useLoad(()=>count?api.get<{page:number;episodes:EpisodeDetails[]}>(`${apiBase}episodes/${anime.id}?page=${metadataPage}`):Promise.resolve({page:metadataPage,episodes:[]}),[anime.id,metadataPage,apiBase,count]);
  const episodeMeta=new Map((meta.data?.page===metadataPage?meta.data.episodes:[]).map(e=>[e.number,e]));
  const episodeList=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{const list=episodeList.current;const active=list?.querySelector<HTMLElement>('.watch-episode-card.selected');if(list&&active){const a=active.getBoundingClientRect(),b=list.getBoundingClientRect();if(a.top<b.top||a.bottom>b.bottom)list.scrollTop+=a.top-b.top-(list.clientHeight-active.offsetHeight)/2;}},[selected,page.start]);
  const episodes = page.start ? Array.from({ length: page.end - page.start + 1 }, (_, i) => page.start + i) : [];
  function choose(ep: number) {
    if (!Number.isInteger(ep) || ep < 1 || ep > count || ep === selected) return;
    if(roomGuest)return;
    userSelected.current=true;setTarget(null);
    if(room){void roomControl.publish({episode:ep,position:0,playing:roomState?.state.playing??false});return;}
    setJump('');
    setSelected(ep);
    setPageAnchor(ep);
  }
  function go(step: EpisodeStep) {
    if (roomGuest||step.episode === null) return;
    if (selected!==null && step.episode>selected && skipFillers && step.skipped)creditRange(selected+1,step.episode-1);
    choose(step.episode);
  }
  function skipEpisode() {
    if(roomGuest||selected===null||!currentKind)return;
    creditRange(selected,selected);
    if(next.episode!==null)go(next);
  }
  function controls(savedEpisode:number|null,resumeNotice:string,retryResume:()=>void){
    const warning=syncEnabled&&!!(historyWarning||syncError||resumeNotice||markError);
    return <>
      <div className={'watch-settings-anchor'+(warning?' has-warning':'')}>
        <button type="button" className="watch-top-button" title={warning?'Настройки · проблемы синхронизации':'Настройки'} aria-label={warning?'Настройки просмотра: проблема синхронизации':'Настройки просмотра'} aria-expanded={settingsOpen} aria-controls="watch-settings-panel" onClick={()=>setSettingsOpen(v=>!v)}><span>Настройки</span><I.chevron size={16} className="watch-settings-chevron"/></button>
        {settingsOpen?<section id="watch-settings-panel" className="watch-settings" aria-label="Настройки просмотра">
          <div className="watch-settings-head"><strong>Настройки просмотра</strong><button type="button" className="watch-icon-button" aria-label="Закрыть настройки" onClick={()=>setSettingsOpen(false)}>×</button></div>
          <div className="watch-preview-options">
            <Checkbox checked={prefs.autoSkipOpening} onChange={v=>changePrefs({autoSkipOpening:v})} label="Автопропуск опенинга" />
            <Checkbox checked={prefs.autoSkipEnding} onChange={v=>changePrefs({autoSkipEnding:v})} label="Автопропуск эндинга" />
            <Checkbox checked={autoAdvance} onChange={v=>changePrefs({autoAdvance:v})} label="Автопереход к следующей серии" />
            <Checkbox checked={skipFillers} disabled={!marks.length} onChange={v=>changePrefs({skipFillers:v})} label="Пропускать филлеры и пересказы" />
            <Checkbox checked={theater} onChange={v=>changePrefs({theater:v})} label="Широкий экран" />
          </div>
          {accountAllowed?<Toggle on={syncEnabled} onChange={setSyncEnabled} label="Сохранять прогресс и озвучку" />:<Link className="link" to={'/login?next='+encodeURIComponent('/anime/'+anime.url+'#t-watch')}>Войти, чтобы сохранять прогресс</Link>}
          {warning?<div className="watch-sync-warning" role="status">
            <strong>Синхронизация аккаунта</strong>
            {historyWarning?<div>{historyWarning} <button className="link" onClick={()=>setHistoryAttempt(v=>v+1)}>Повторить загрузку</button></div>:null}
            {markError?<div>{markError} <button className="link" onClick={()=>setMarkError('')}>Повторить сохранение отметок</button></div>:null}
            {syncError?<div>{syncError} <button className="link" onClick={()=>setSyncError('')}>Повторить сохранение</button></div>:null}
            {resumeNotice?<div>{resumeNotice} <button className="link" onClick={retryResume}>Перезагрузить плеер</button></div>:null}
          </div>:null}
          {!syncEnabled&&Object.keys(pendingMarks).length>0?<small className="muted">Отметки только в этой вкладке. {accountAllowed?'Включи сохранение, чтобы синхронизировать.':'Войди, чтобы сохранять отметки.'}</small>:null}
          {selected!==null?<button type="button" className="watch-top-button" onClick={()=>markEpisode(selected)}>{isDone(selected)?'Отметить непросмотренной':'Отметить просмотренной'}</button>:null}
          {!roomGuest&&currentKind&&selected!==null&&!isDone(selected)?<button className="watch-top-button" onClick={()=>{skipEpisode();setSettingsOpen(false);}}>Пропустить {currentKind==='filler'?'филлер':'пересказ'}</button>:null}
          {!roomGuest&&skipFillers&&next.skipped>0&&next.episode===null&&selected!==null?<button className="watch-top-button" onClick={()=>creditRange(selected+1,count)}>Пропустить оставшиеся филлеры</button>:null}
          {savedEpisode!==null&&savedEpisode!==selected?<button className="watch-top-button" onClick={()=>{choose(savedEpisode);setSettingsOpen(false);}}>Продолжить серию {savedEpisode}</button>:null}
        </section>:null}
      </div>
      <div className="watch-episode-switch">
        <button type="button" className="watch-icon-button" aria-label="Предыдущая серия" title="Предыдущая серия" disabled={previous.episode===null||roomGuest} onClick={()=>go(previous)}>‹</button>
        <span className="watch-current-number" aria-label={`Серия ${selected??'—'}`} title={selected?episodeMeta.get(selected)?.title:undefined}>{selected??'—'}</span>
        <button type="button" className="watch-icon-button" aria-label="Следующая серия" title="Следующая серия" disabled={next.episode===null||roomGuest} onClick={()=>go(next)}>›</button>
      </div>
    </>;
  }
  return (
    <div className={embedded?"watch-inline":"page watch-page"}>
      {!embedded?<Ambient src={anime.posterFull || anime.poster} />:null}
      <div className={embedded?"watch-preview watch-embedded":"wrap watch-preview"}>
        {!embedded?<><Link className="watch-back link" to={'/anime/' + anime.url}>← К аниме</Link><div className="watch-preview-heading"><Poster src={anime.poster} alt="" style={{width:48,borderRadius:8}}/><CompactTitle title={anime.title} className="watch-title"/></div></>:null}
        <div className={`watch-preview-grid${theater?' theater':''}`}>
          <section className="watch-preview-main" aria-label="Просмотр">
            {selected!==null&&(!room||roomState&&!roomState.closed&&roomState.state.episode<=count)?<KodikPreview key={anime.id} onGoNext={()=>{if(selected!==null)markWatched(selected);go(next);}} onGoPrevious={()=>go(previous)} previousEpisode={previous.episode} title={{anime:anime.title,name:episodeMeta.get(roomState?.state.episode??selected)?.title||undefined}} tvMode={tvMode} apiBase={apiBase} animeId={anime.id} episode={roomState?.state.episode??selected} hasMalId={!!anime.malId} syncEnabled={syncEnabled} prefs={prefs} localKey={localKey} onPositions={updatePositions} seekTarget={target} onSeekHandled={id=>setTarget(old=>old?.nonce===id?null:old)} room={roomControl.sync?.room.closed?null:roomControl.sync} roomActive={!!room} onRoomAction={roomControl.publish} onRoomWait={roomControl.reportWait} onRoomRequest={roomControl.requestResume} onPrefs={changePrefs} nextEpisode={next.episode} controls={controls} onComplete={(cp,advance,source)=>{markWatched(source.episode);recordCompletion(cp,source.episode,true);enqueue([{episode:source.episode,kind:'played',duration:cp.duration,position:cp.position,played:cp.played,approvedSkips:cp.approvedSkips??[],tailSkipped:cp.tailSkipped,ended:true,trackId:source.trackId,season:source.season}]);if(advance)go(next);}}/>:<div className="watch-preview-screen"><p className="watch-preview-empty">{room?roomControl.notice||(roomState&&roomState.state.episode>count?'Серия ещё не доступна':'Подключение к комнате…'):'Серии ещё не вышли'}</p></div>}
            {room?<div className="watch-room-status"><small role="status" className="muted">{roomControl.notice||(!roomState?'Подключение к комнате…':roomState.waiting?.count?(roomState.waiting.byMe?'Ожидаем твоё видео — досмотри рекламу или нажми Play':'Ожидаем участников: '+roomState.waiting.count):roomState.state.playing?'Совместный просмотр':roomState.pause.byMe?'Ты поставил на паузу':'Ожидание продолжения')}</small>{roomState&&!roomState.closed?<><button type="button" className="btn primary sm" title="Управление общей паузой; можно использовать кнопки внутри видео" disabled={!!roomState.waiting?.byMe||roomControl.busy||(!roomState.state.playing&&!roomState.pause.canResume&&roomState.pause.requested)} onClick={()=>{if(roomState.state.playing||roomState.pause.canResume)void roomControl.publish({playing:!roomState.state.playing});else void roomControl.requestResume();}}>{roomState.waiting?.byMe?'Ожидание твоего видео':roomState.state.playing?'Пауза для всех':roomState.pause.canResume?'Продолжить просмотр':roomState.pause.requested?'Запрос отправлен':'Попросить продолжить'}</button><button type="button" className="btn ghost sm" aria-label={roomControl.sound.enabled&&roomControl.sound.ready?'Выключить звук уведомлений':'Включить звук уведомлений'} data-room-sound title="Звук запроса на продолжение" onClick={roomControl.sound.toggle}>{roomControl.sound.enabled&&roomControl.sound.ready?'Звук вкл.':'Включить звук'}</button>{roomState.host&&!roomGuest?<form className="watch-room-seek" onSubmit={e=>{e.preventDefault();const seconds=parseTimecode(roomSeek);if(seconds!==null&&seconds<=21600){void roomControl.publish({position:seconds});setRoomSeek('');}}}><input className="field" aria-label="Общая позиция комнаты" placeholder="мм:сс" value={roomSeek} onChange={e=>setRoomSeek(e.target.value.replace(/[^0-9:]/g,'').slice(0,8))}/><button className="btn ghost sm" disabled={roomControl.busy||parseTimecode(roomSeek)===null||Number(parseTimecode(roomSeek))>21600}>К моменту</button></form>:null}{(roomState.pause.byMe||roomState.waiting?.byMe)&&roomState.pause.requested?<strong role="alert" className="watch-room-request">Участник просит продолжить просмотр</strong>:null}</>:null}{roomContext?<Link className="link" to={'/anime/'+anime.url}>Выйти из комнаты</Link>:<button type="button" className="link" onClick={leaveRoom}>Выйти из комнаты</button>}</div>:null}
          </section>
          <div className="watch-episodes-slot">
          <aside className="watch-preview-episodes">
            <div className="watch-episodes-header">
              <h2>Серии</h2>
              <span className="watch-done-count" title="Просмотрено">{doneCount} / {count}</span>
            </div>
            {count ? <>
              <div className="watch-series-progress"><span style={{width:Math.min(100,100*doneCount/count)+'%'}}/></div>
              <form className="watch-jump" onSubmit={e=>{e.preventDefault();const ep=Number(jump);if(Number.isInteger(ep)&&ep>=1&&ep<=count){choose(ep);setPageAnchor(ep);setJump('');}}}><input type="number" min={1} max={count} inputMode="numeric" placeholder="Номер серии" aria-label="Номер серии" value={jump} onChange={e=>setJump(e.target.value)}/><button className="btn ghost sm" disabled={roomGuest||!jump||Number(jump)<1||Number(jump)>count||!Number.isInteger(Number(jump))}>Перейти</button></form>
              <div ref={episodeList} className="watch-preview-episode-grid">{episodes.map(ep=>{
                const kind=markerByEpisode.get(ep),done=isDone(ep),detail=episodeMeta.get(ep);
                const skipped=manualMarks[ep]===undefined&&done&&['filler','recap'].includes(displayedHistory.get(ep)??'');
                return <article key={ep} className={'watch-episode-card'+(ep===selected?' selected':'')+(done?' finished':'')+(skipped?' skipped':'')}>
                  <EpisodeOpen ep={ep} detail={detail} poster={anime.poster} kind={kind} progress={done?0:partialPercent(positions.get(ep))} locked={roomGuest} selected={ep===selected} choose={()=>choose(ep)}/>
                  <button type="button" className={'watch-mark'+(pendingMarks[ep]?' pending':'')} aria-pressed={done} title={(done?'Отметить непросмотренной':'Отметить просмотренной')+(pendingMarks[ep]?' · ещё не сохранено в аккаунте':'')} aria-label={'Серия '+ep+': '+(done?'отметить непросмотренной':'отметить просмотренной')} onClick={()=>markEpisode(ep)}>{done?<I.eyeOff size={16}/>:<I.eye size={16}/>}</button>
                </article>;
              })}</div>
              {count > 20 ? <div className="watch-preview-pagination">
                <button className="btn ghost sm" disabled={page.start <= 1} onClick={() => setPageAnchor(Math.max(1, page.start - 20))}>←</button>
                <span className="muted">{page.start}–{page.end}</span>
                <button className="btn ghost sm" disabled={page.end >= count} onClick={() => setPageAnchor(page.end + 1)}>→</button>
              </div> : null}
            </> : <p className="muted">Нет вышедших серий.</p>}
          </aside>
          </div>
        </div>
      </div>
    </div>
  );
}

function markerLabel(kind: SkipKind): string { return kind === 'filler' ? 'Филлер' : 'Пересказ'; }

function browserStorage():Storage|undefined {
  try { return window.localStorage; } catch { return undefined; }
}

function EpisodeCover({image,poster,number,kind,progress}:{image?:string;poster:string|null;number:number;kind?:SkipKind;progress:number}){const [failed,setFailed]=useState<string[]>([]);const src=image&&!failed.includes(image)?image:poster&&!failed.includes(poster)?poster:null;return <span className={'watch-episode-cover'+(image&&src===image?' actual':'')+(kind?' marked':'')} title={kind?markerLabel(kind):undefined}>{src?<img src={src} loading="lazy" alt="" referrerPolicy="no-referrer" onError={()=>setFailed(old=>[...old,src])}/>:null}<span>{number}</span>{progress>0?<i className="watch-episode-progress" aria-label={`Позиция ${Math.round(progress)}%`} style={{width:progress+'%'}}/>:null}</span>;}

function EpisodeOpen({ep,detail,poster,kind,progress,locked,selected,choose}:{ep:number;detail?:EpisodeDetails;poster:string|null;kind?:SkipKind;progress:number;locked:boolean;selected:boolean;choose:()=>void}){
 const title=detail?.title??`Серия ${ep}`,{ref,overflow}=useCompactTitle(title);
 const [showTitle,setShowTitle]=useState(false);
 return <div className="watch-episode-main">
   <button type="button" className="watch-episode-open" disabled={locked} aria-current={selected?'true':undefined} aria-label={`Серия ${ep}: ${title}${kind?', '+markerLabel(kind):''}`} title={title} onClick={choose}/>
   <EpisodeCover image={detail?.thumbnail} poster={poster} number={ep} kind={kind} progress={progress}/>
   <div className="watch-episode-copy">
     <strong ref={el=>{ref.current=el;}} className="watch-episode-title">{title}</strong>
     {detail?.title?<div className="watch-episode-meta"><span className="watch-episode-name">Серия {ep}</span>{overflow?<button type="button" className="watch-episode-more link" aria-haspopup="dialog" aria-label={`Полное название серии ${ep}`} onClick={()=>setShowTitle(true)}>Ещё</button>:null}</div>:null}
   </div>
   {showTitle?<Modal size="sm" label={`Название серии ${ep}`} title={`Серия ${ep}`} onClose={()=>setShowTitle(false)}><p className="watch-full-episode-title">{title}</p></Modal>:null}
 </div>;
}
