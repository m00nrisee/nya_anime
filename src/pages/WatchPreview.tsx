import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { AnimeFull, Entry } from '../../shared/types';
import type { PlaybackStatus, EpisodeDetails } from '../../shared/playback';
import { loadPlayerPreferences, normalizePlayerPreferences, savePlayerPreferences, type PlayerPreferences } from '../../shared/playerPreferences';
import { creditCompleted, creditGuideRange, type EpisodeCredit } from '../../shared/episodeCredit';
import { activeSkipSegment, validVideoDuration, type SkipTimesResult } from '../../shared/skipTimes';
import { adjacentEpisode, autoAdvanceTarget, type EpisodeStep, type WatchMarkers, type SkipKind } from '../../shared/watchNavigation';
import { playbackResumePoint, updatePlaybackCheckpoint, creditExplicitSkip, creditedPlayback, type PlaybackCheckpoint, type PlaybackSample, type PlayedRange } from '../../shared/playbackProgress';
import { Checkbox, Toggle } from '../components/ds';
import { KodikPreview } from '../components/KodikPreview';
import { Ambient, ErrorBox, I, Poster, Skeleton, useLoad } from '../components/ui';
import { api } from '../lib/api';
import { airedEpisodes, chooseEpisode, episodeWindow, countCreditedEpisodes, type WatchProgress } from '../lib/watchPreview';
import './watchPreview.css';

type ProgressClaim={episode:number;kind:'played';duration:number;position:number;played:PlayedRange[];approvedSkips:PlayedRange[];ended:true;trackId:string;season:number}|{episode:number;kind:SkipKind;explicit:true};
type AnimeResponse = { anime: AnimeFull; entry: Entry | null; progress?: WatchProgress[] };

export default function WatchPreview() {
  const { id } = useParams();
  const [query] = useSearchParams();
  const r = useLoad(() => api.get<AnimeResponse>('/api/anime/' + encodeURIComponent(id!)), [id]);
  const status = useLoad(() => api.get<PlaybackStatus>('/api/playback/status'), []);
  if (r.error) return <main className="wrap"><ErrorBox text={r.error} retry={r.reload} /></main>;
  if (!r.data || (r.loading && r.data.anime.url !== id && String(r.data.anime.id) !== id))
    return <main className="wrap" style={{ paddingTop: 32 }}><Skeleton h={420} r={20} /></main>;
  return <Preview key={r.data.anime.id + ':' + (query.get('episode') ?? '')} data={r.data} requested={query.get('episode')} status={status.data} statusError={status.error} />;
}

export function Preview({ data, requested, status, statusError, embedded=false,onSynced }: { data: AnimeResponse; requested: string | null; status: PlaybackStatus | null; statusError: string | null; embedded?:boolean;onSynced?:()=>void }) {
  const { anime, entry } = data;
  const count = airedEpisodes(anime);
  const watched = Math.min(count, Math.max(0, entry?.episode ?? 0));
  const [selected, setSelected] = useState(() => chooseEpisode(count, watched, data.progress ?? [], requested));
  const [pageAnchor, setPageAnchor] = useState<number | null>(selected);
  const [jump,setJump]=useState('');
  const markersRequest = useLoad(() => api.get<WatchMarkers>(`/api/anime/${anime.id}/watch-markers`), [anime.id]);
  const markings = markersRequest.data?.animeId === anime.id ? markersRequest.data : null;
  const marks = (markings?.markers ?? []).filter(m => m.ep <= count);
  const markerByEpisode = new Map(marks.map(m => [m.ep,m.kind]));
  const [prefs,setPrefs] = useState(() => loadPlayerPreferences(browserStorage()));
  const {skipFillers,autoAdvance,theater,autoResume} = prefs;
  function changePrefs(patch:Partial<PlayerPreferences>) {
    setPrefs(old => normalizePlayerPreferences({...old,...patch}));
  }
  useEffect(() => { savePlayerPreferences(browserStorage(),prefs); },[prefs]);
  const [manualMarks,setManualMarks]=useState<Record<number,boolean>>({});
  const [markBusy,setMarkBusy]=useState<number|null>(null);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [credits,setCredits] = useState<EpisodeCredit[]>([]);
  const [syncEnabled,setSyncEnabled]=useState(embedded);
  const [queue,setQueue]=useState<ProgressClaim[]>([]);
  const [syncError,setSyncError]=useState('');
  
  const [syncedEpisode,setSyncedEpisode]=useState(watched);
  const [accountHistory,setAccountHistory]=useState<Map<number,EpisodeCredit['kind']>>(()=>new Map());
  const [historyWarning,setHistoryWarning]=useState('');
  useEffect(()=>{
    if(!syncEnabled)return;
    let alive=true;
    api.get<{contiguous:number;episodes:[number,EpisodeCredit['kind']][];marks:[number,boolean][]}>(`/api/playback/preview-progress/${anime.id}`)
      .then(r=>{if(alive){setAccountHistory(new Map(r.episodes));setManualMarks(Object.fromEntries(r.marks??[]));setSyncedEpisode(old=>Math.max(old,r.contiguous));setHistoryWarning('');}})
      .catch(()=>{if(alive)setHistoryWarning('Не удалось загрузить сохранённые отметки серий.');});
    return()=>{alive=false;};
  },[syncEnabled,anime.id]);
  const inFlight=useRef(false);
  function enqueue(claims:ProgressClaim[]){
    if(!syncEnabled||mode!=='official'||!claims.length)return;
    setQueue(old=>[...old,...claims]);
  }
  useEffect(()=>{
    if(!syncEnabled||!queue.length||syncError||inFlight.current||markBusy!==null)return;
    inFlight.current=true;
    const claim=queue[0];
    api.post<{state:'saved';changed:boolean;contiguous:number;kind:EpisodeCredit['kind']|null}>(`/api/playback/preview-progress/${anime.id}`,claim)
      .then(result=>{
        if(result.state!=='saved')throw new Error('Сохранение не подтверждено');
        setSyncedEpisode(result.contiguous);
        if(result.kind){const kind=result.kind;setAccountHistory(old=>new Map(old).set(claim.episode,kind));}
        onSynced?.();
        setManualMarks(old=>{const next={...old};delete next[claim.episode];return next;});
        inFlight.current=false;
        setQueue(old=>old.slice(1));
      })
      .catch(e=>{inFlight.current=false;setSyncError(e instanceof Error?e.message:'Не удалось сохранить серию');});
  },[syncEnabled,queue,syncError,anime.id,markBusy]);
  
  const creditedSet=new Set(credits.map(e=>e.episode));
  const displayedHistory=new Map(accountHistory);
  for(const c of credits) if(displayedHistory.get(c.episode)!=='played')displayedHistory.set(c.episode,c.kind);
  const contiguous=Math.max(watched,syncedEpisode);
  const isDone=(ep:number)=>manualMarks[ep]??(ep<=contiguous||displayedHistory.has(ep));
  const doneCount=countCreditedEpisodes(count,contiguous,displayedHistory.keys())+Object.entries(manualMarks).reduce((n,[key,value])=>{const ep=Number(key);if(ep<1||ep>count)return n;const was=ep<=contiguous||displayedHistory.has(ep);return n+Number(value)-Number(was);},0);
  async function markEpisode(ep:number){
    if(markBusy!==null||!syncEnabled||queue.length||inFlight.current)return;
    setMarkBusy(ep);
    try{const value=!isDone(ep);await api.put('/api/playback/preview-mark/'+anime.id,{episode:ep,watched:value});setManualMarks(old=>({...old,[ep]:value}));setHistoryWarning('');}
    catch{setHistoryWarning('Не удалось сохранить отметку. Попробуй ещё раз.');}
    finally{setMarkBusy(null);}
  }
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
  
  const [mode,setMode]=useState<'official'|'file'>('official');
  const [file, setFile] = useState<File | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const player = useRef<HTMLVideoElement | null>(null);
  const saved = useRef(new Map<string, PlaybackCheckpoint>());
  const activeFile = useRef<string | null>(null);
  const [checkpoint, setCheckpoint] = useState<PlaybackCheckpoint | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [skipData, setSkipData] = useState<{ key: string; result: SkipTimesResult } | null>(null);
  const lookupKey = localUrl && selected !== null && videoDuration !== null && anime.malId ? JSON.stringify([localUrl,selected,videoDuration]) : null;
  const times = lookupKey && skipData?.key === lookupKey ? skipData.result : null;
  const activeSegment = times?.state === 'available' && checkpoint && Math.abs(times.duration-checkpoint.duration) <= .25 ? activeSkipSegment(checkpoint.position,checkpoint.duration,times.segments) : null;
  useEffect(() => {
    if (!lookupKey || selected === null || videoDuration === null) return;
    let alive = true;
    api.get<SkipTimesResult>(`/api/anime/${anime.id}/skip-times?episode=${selected}&duration=${videoDuration}`)
      .then(result => { if(alive) setSkipData({key:lookupKey,result}); })
      .catch(() => { if(alive) setSkipData({key:lookupKey,result:{state:'unavailable',duration:videoDuration,segments:[]}}); });
    return () => { alive = false; };
  }, [lookupKey,anime.id,selected,videoDuration]);
  const key = file ? testFileKey(selected, file) : null;
  const page = episodeWindow(count, pageAnchor,20);
  const metadataPage=Math.floor(Math.max(0,page.start-1)/100)+1;
  const meta=useLoad(()=>anime.malId?api.get<{page:number;episodes:EpisodeDetails[]}>(`/api/playback/preview-episodes/${anime.id}?page=${metadataPage}`):Promise.resolve({page:metadataPage,episodes:[]}),[anime.id,metadataPage]);
  const episodeMeta=new Map((meta.data?.page===metadataPage?meta.data.episodes:[]).map(e=>[e.number,e]));
  const episodeList=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{const list=episodeList.current;const active=list?.querySelector<HTMLElement>('.watch-episode-card.selected');if(list&&active){const a=active.getBoundingClientRect(),b=list.getBoundingClientRect();if(a.top<b.top||a.bottom>b.bottom)list.scrollTop+=a.top-b.top-(list.clientHeight-active.offsetHeight)/2;}},[selected,page.start]);
  const episodes = page.start ? Array.from({ length: page.end - page.start + 1 }, (_, i) => page.start + i) : [];
  useEffect(() => {
    if (!file) { setLocalUrl(null); return; }
    const url = URL.createObjectURL(file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function closeFile() {
    if (player.current) capture(player.current);
    activeFile.current = null;
    setFile(null);
    setLocalUrl(null);
    setMediaError(false);
    setCheckpoint(null);
    setVideoDuration(null);
    setSkipData(null);
  }
  function openFile(f: File) {
    const id = testFileKey(selected, f);
    activeFile.current = id;
    setMediaError(false);
    setFile(f);
    setCheckpoint(saved.current.get(id) ?? null);
  }
  function capture(video: HTMLVideoElement, ended = false) {
    if (!key || key !== activeFile.current) return null;
    const next = updatePlaybackCheckpoint(saved.current.get(key) ?? null, mediaSample(video,ended));
    if (next) { saved.current.set(key, next); setCheckpoint(next); recordCompletion(next); }
    return next;
  }
  function restore(video: HTMLVideoElement) {
    if (!key || key !== activeFile.current) return;
    if (validVideoDuration(video.duration)) setVideoDuration(video.duration);
    // Некоторые мобильные браузеры ограничивают программное управление громкостью.
    try { video.volume = prefs.volume; video.muted = prefs.muted; video.playbackRate = prefs.rate; } catch { /* native defaults */ }
    const position = playbackResumePoint(saved.current.get(key) ?? null, video.duration);
    if (position > 0) video.currentTime = position;
    capture(video);
  }
  function skipCurrentSegment() {
    const video = player.current;
    if (!video || !key || key !== activeFile.current || times?.state !== 'available' ||
        Math.abs(times.duration-video.duration) > 0.25) return;
    const segment = activeSkipSegment(video.currentTime,video.duration,times.segments);
    if (!segment) return;
    const next = creditExplicitSkip(saved.current.get(key) ?? null,mediaSample(video),segment);
    try { video.currentTime = segment.end; } catch { return; }
    if (next) { saved.current.set(key,next); setCheckpoint(next); recordCompletion(next); }
  }
  function choose(ep: number) {
    if (!Number.isInteger(ep) || ep < 1 || ep > count || ep === selected) return;
    closeFile();
    setJump('');
    setSelected(ep);
    setPageAnchor(ep);
  }
  function go(step: EpisodeStep, _automatic = false) {
    if (step.episode === null) return;
    if (selected!==null && step.episode>selected && skipFillers && step.skipped)creditRange(selected+1,step.episode-1);
    choose(step.episode);
  }
  function skipEpisode() {
    if(selected===null||!currentKind)return;
    creditRange(selected,selected);
    if(next.episode!==null)go(next);
    else closeFile();
  }
  function finish(video: HTMLVideoElement) {
    const completed = capture(video, true);
    const target = autoAdvanceTarget(next, { enabled: autoAdvance, ended: video.ended, complete: completed?.complete === true });
    if (target !== null) go(next, true);
  }
  return (
    <div className={embedded?"watch-inline":"page watch-page"}>
      {!embedded?<Ambient src={anime.posterFull || anime.poster} />:null}
      <div className={embedded?"watch-preview watch-embedded":"wrap watch-preview"}>
        {!embedded?<><Link className="watch-back link" to={'/anime/' + anime.url}>← К аниме</Link>
        <div className="watch-preview-heading">
          <Poster src={anime.poster} alt="" style={{ width: 48, borderRadius: 8, flexShrink: 0 }} />
          <div className="grow col" style={{ gap: 6, minWidth: 0 }}>
            <h1>{anime.title}</h1>
            <span className="muted">{[anime.kind, anime.year, selected ? `Серия ${selected}` : null].filter(Boolean).join(' · ')}</span>
          </div>
          <button className="btn ghost sm watch-theater-toggle" aria-pressed={theater} onClick={() => changePrefs({theater:!theater})}>{theater ? 'Обычный режим' : 'Широкий экран'}</button>
          
        </div></>:<div className="watch-inline-heading"><div><h2>Смотреть</h2><span className="watch-current-title">{selected?('Серия '+selected+(episodeMeta.get(selected)?.title?' · '+episodeMeta.get(selected)?.title:'')):'Серии ещё не вышли'}</span></div><div className="watch-head-actions"><button className="btn ghost sm" aria-expanded={settingsOpen} onClick={()=>setSettingsOpen(v=>!v)}>Настройки</button><button className="btn ghost sm watch-theater-toggle" aria-pressed={theater} onClick={()=>changePrefs({theater:!theater})}>{theater?"Обычный экран":"Широкий экран"}</button></div></div>}
        <div className="watch-source-tabs" role="group" aria-label="Источник"><button className={mode==='official'?'active':''} onClick={()=>{closeFile();setMode('official');}} aria-pressed={mode==='official'}>Онлайн</button><button className={mode==='file'?'active':''} onClick={()=>setMode('file')} aria-pressed={mode==='file'}>Свой файл</button>{!embedded?<button onClick={()=>setSettingsOpen(v=>!v)} aria-expanded={settingsOpen}>Настройки</button>:null}</div>
            {settingsOpen?<section className="watch-settings"><h3>Настройки просмотра</h3>
            <div className="watch-preview-options">
              <Checkbox checked={skipFillers} disabled={!marks.length} onChange={v=>changePrefs({skipFillers:v})} label="Пропускать филлеры и пересказы" />
              {mode==='official'?<Checkbox checked={autoResume} onChange={v=>changePrefs({autoResume:v})} label="Автоматически продолжать просмотр" />:null}
              {mode==='official'?<><Checkbox checked={prefs.autoSkipOpening} onChange={v=>changePrefs({autoSkipOpening:v})} label="Автопропуск опенинга" />
              <Checkbox checked={prefs.autoSkipEnding} onChange={v=>changePrefs({autoSkipEnding:v})} label="Автопропуск эндинга" /></>:null}
              <Checkbox checked={autoAdvance} onChange={v=>changePrefs({autoAdvance:v})} label="Автопереход к следующей серии" />
            </div>
            {mode==='official'?<Toggle on={syncEnabled} onChange={setSyncEnabled} label="Сохранять прогресс и озвучку" />:null}
            </section>:null}
        <div className={`watch-preview-grid${theater ? ' theater' : '' }`}>
          <section className="watch-preview-main">
            {mode==='official'&&selected!==null?<KodikPreview key={anime.id} animeId={anime.id} episode={selected} hasMalId={!!anime.malId} syncEnabled={syncEnabled} onChooseEpisode={choose} prefs={prefs} onPrefs={changePrefs} nextEpisode={next.episode} onComplete={(cp,advance,source)=>{recordCompletion(cp,source.episode,true);enqueue([{episode:source.episode,kind:'played',duration:cp.duration,position:cp.position,played:cp.played,approvedSkips:cp.approvedSkips??[],ended:true,trackId:source.trackId,season:source.season}]);if(advance)go(next,true);}}/>:null}
            {mode==='file'?<>
            <div className="watch-preview-screen">
              {localUrl && file ? <video ref={player} key={localUrl} src={localUrl} controls playsInline preload="metadata" onLoadedMetadata={e => restore(e.currentTarget)} onDurationChange={e => { if (key && key === activeFile.current && validVideoDuration(e.currentTarget.duration)) setVideoDuration(e.currentTarget.duration); }} onTimeUpdate={e => capture(e.currentTarget)} onPause={e => capture(e.currentTarget)} onSeeked={e => capture(e.currentTarget)} onEnded={e => finish(e.currentTarget)} onVolumeChange={e => { if (key && key === activeFile.current) changePrefs({volume:e.currentTarget.volume,muted:e.currentTarget.muted}); }} onRateChange={e => { if (key && key === activeFile.current) changePrefs({rate:e.currentTarget.playbackRate}); }} onError={() => setMediaError(true)} /> :
                <div className="watch-preview-empty">
                  <div className="watch-preview-play"><I.play /></div>
                  <h2 className="h3">Видеоплеер</h2>
                  <p className="muted">{statusError ? 'Не удалось проверить состояние сервера.' : status?.state === 'disabled' ? 'Источник видео пока не подключён.' : 'Для предпросмотра выбери свой видеофайл.'}</p>
                  <label className="btn primary watch-preview-file">
                    Выбрать видеофайл
                    <input type="file" accept="video/*,.mp4,.webm,.ogg,.mov" onChange={e => { const f = e.target.files?.[0]; if (f) openFile(f); }} />
                  </label>
                  <p className="watch-preview-note">Файл открывается только в браузере. Он не загружается на сервер.</p>
                </div>}
              {file && activeSegment ? <button className="watch-skip-segment btn primary" onClick={skipCurrentSegment}>{activeSegment.kind === 'op' ? 'Пропустить опенинг' : 'Пропустить эндинг'} →</button> : null}
            </div>
            {file && times?.state === 'available' ? <div className="watch-preview-note">Таймкоды: <a className="link" href="https://aniskip.com/" target="_blank" rel="noreferrer">AniSkip</a> · могут различаться у разных версий.</div> : null}
            {mediaError ? <span className="err" role="alert">Браузер не смог воспроизвести файл. Попробуй MP4 или WebM.</span> : null}
            {file ? <div className="watch-preview-filebar"><span className="muted clamp2">{file.name}</span><button className="btn ghost sm" onClick={closeFile}>Закрыть файл</button></div> : null}
            {file && checkpoint ? <div className="watch-checkpoint">
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontWeight: 600 }}>{checkpoint.complete ? 'Локальный тест: видео просмотрено' : 'Локальный прогресс'}</span>
                <span className="muted">{formatPosition(checkpoint.position)} / {formatPosition(checkpoint.duration)}</span>
              </div>
              <progress max={100} value={Math.min(100, creditedPlayback(checkpoint) / checkpoint.duration * 100)} aria-label="Учтённый прогресс, включая явно пропущенные OP и ED" />
              <div className="watch-preview-note">Засчитано {Math.min(100, Math.floor(creditedPlayback(checkpoint) / checkpoint.duration * 100))}% · реально воспроизведено {Math.min(100, Math.floor(checkpoint.covered / checkpoint.duration * 100))}%. OP/ED включены в итог. Обычная перемотка не засчитывается. При повторном открытии этого файла в текущей странице позиция восстановится.</div>
            </div> : null}
            </>:null}
            <div className="watch-preview-toolbar">
              <button className="btn ghost" disabled={previous.episode===null} onClick={()=>go(previous)}>← Предыдущая</button>
              <div className="watch-toolbar-middle">{selected!==null&&syncEnabled&&mode==='official'?<button className="btn ghost sm" disabled={markBusy!==null||queue.length>0} aria-pressed={isDone(selected)} onClick={()=>void markEpisode(selected)}>{isDone(selected)?'✓ Просмотрено':'Отметить просмотренным'}</button>:null}</div>
              <button className="btn ghost" disabled={next.episode===null} onClick={()=>go(next)}>Следующая →</button>
            </div>
            {currentKind&&selected!==null&&!isDone(selected)?<button className="btn ghost sm" onClick={skipEpisode}>Пропустить {currentKind==='filler'?'филлер':'пересказ'}</button>:null}

            {skipFillers&&next.skipped>0&&next.episode===null&&selected!==null?<button className="btn ghost sm" onClick={()=>creditRange(selected+1,count)}>Пропустить оставшиеся филлеры</button>:null}
            {historyWarning?<p className="err" role="alert">{historyWarning}</p>:null}
            {syncError?<div className="err" role="alert">{syncError} <button className="link" onClick={()=>setSyncError('')}>Повторить</button></div>:null}
          </section>
          <aside className="watch-preview-episodes">
            <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <h2 className="h3">Серии</h2>
              <span className="watch-done-count">{doneCount} / {count}</span>
            </div>
            {count ? <>
              <div className="watch-series-progress"><span style={{width:Math.min(100,100*doneCount/count)+'%'}}/></div>
              <form className="watch-jump" onSubmit={e=>{e.preventDefault();const ep=Number(jump);if(Number.isInteger(ep)&&ep>=1&&ep<=count){choose(ep);setPageAnchor(ep);setJump('');}}}><input type="number" min={1} max={count} inputMode="numeric" placeholder="Номер серии" aria-label="Номер серии" value={jump} onChange={e=>setJump(e.target.value)}/><button className="btn ghost sm" disabled={!jump||Number(jump)<1||Number(jump)>count||!Number.isInteger(Number(jump))}>Перейти</button></form>
              <div ref={episodeList} className="watch-preview-episode-grid">{episodes.map(ep=>{
                const kind=markerByEpisode.get(ep),done=isDone(ep),detail=episodeMeta.get(ep);
                const skipped=manualMarks[ep]===undefined&&done&&['filler','recap'].includes(displayedHistory.get(ep)??'');
                return <article key={ep} className={'watch-episode-card'+(ep===selected?' selected':'')+(done?' finished':'')}>
                  <button className="watch-episode-open" aria-current={ep===selected?'true':undefined} onClick={()=>choose(ep)}>
                    <EpisodeCover image={detail?.thumbnail} poster={anime.poster} number={ep}/>
                    <span className="watch-episode-copy"><strong>Серия {ep}</strong>{detail?.title?<span className="watch-episode-name" title={detail.title}>{detail.title}</span>:null}{kind?<span className="watch-episode-kind">{markerLabel(kind)}</span>:null}</span>
                  </button>
                  <button className={'watch-mark'+(done?' marked':'')} disabled={!syncEnabled||mode!=='official'||markBusy!==null||queue.length>0} aria-pressed={done} title={done?'Отметить непросмотренной':'Отметить просмотренной'} aria-label={'Серия '+ep+': '+(done?'отметить непросмотренной':'отметить просмотренной')} onClick={()=>void markEpisode(ep)}>{skipped?'↷':done?'✓':'○'}</button>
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
  );
}

/** Сопоставление только внутри текущей страницы, не сохраняем метаданные файла на сервере или в localStorage. */
function testFileKey(episode: number | null, file: File): string {
  return JSON.stringify([episode, file.name, file.size, file.lastModified, file.type]);
}
function formatPosition(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function markerLabel(kind: SkipKind): string { return kind === 'filler' ? 'Филлер' : 'Пересказ'; }

function mediaSample(video: HTMLVideoElement, ended = false): PlaybackSample {
  const played: PlayedRange[] = [];
  for (let i=0;i<video.played.length;i++) played.push([video.played.start(i),video.played.end(i)]);
  return {position:video.currentTime,duration:video.duration,played,ended};
}

function browserStorage():Storage|undefined {
  try { return window.localStorage; } catch { return undefined; }
}

function EpisodeCover({image,poster,number}:{image?:string;poster:string|null;number:number}){const [failed,setFailed]=useState<string[]>([]);const src=image&&!failed.includes(image)?image:poster&&!failed.includes(poster)?poster:null;return <span className={'watch-episode-cover'+(image&&src===image?' actual':'')}>{src?<img src={src} loading="lazy" alt="" referrerPolicy="no-referrer" onError={()=>setFailed(old=>[...old,src])}/>:null}<span>{number}</span></span>;}
