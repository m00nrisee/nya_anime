import {useEffect,useRef,useState} from 'react';
import type {PlaybackCatalog} from '../../shared/playback';
import type {PlaybackSource} from '../../shared/playbackSource';
import {api} from '../lib/api';
import {decodeKodikMessage,encodeKodikCommand,type KodikCommand} from '../lib/kodikMessages';
import {newKodikSession,reduceKodikSession} from '../lib/kodikSession';

type Source=Extract<PlaybackSource,{state:'available'}>;
function safeSource(value:PlaybackSource,animeId:number,episode:number,trackId:string):Source|null{
 if(value.state!=='available'||value.animeId!==animeId||value.episode!==episode||value.trackId!==trackId||!Number.isSafeInteger(value.season)||value.season<1)return null;
 try{const u=new URL(value.url);return u.protocol==='https:'&&u.origin===value.origin&&!u.username&&!u.password&&!u.search&&!u.hash?value:null;}catch{return null;}
}
function IframePlayer({source}:{source:Source}){
 const frame=useRef<HTMLIFrameElement|null>(null);
 const [session,setSession]=useState(()=>newKodikSession({episode:source.episode,season:source.season,trackId:source.trackId,singleEpisode:true}));
 const [loaded,setLoaded]=useState(false);
 useEffect(()=>{
  const receive=(e:MessageEvent)=>{
   const expected=frame.current?.contentWindow;
   const event=decodeKodikMessage(e,expected,source.origin,[source.origin]);if(!event)return;
   const at=performance.now();setSession(s=>reduceKodikSession(s,event,at));
  };
  window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[source.origin]);
 function send(command:KodikCommand){
  const v=encodeKodikCommand(command,source.origin,[source.origin]);if(v)frame.current?.contentWindow?.postMessage(v.message,v.targetOrigin);
 }
 const cp=session.checkpoint;
 return <div className="col" style={{gap:12}}>
  <div className="watch-preview-screen"><iframe ref={frame} src={source.url} title="Официальный тестовый видеоплеер" onLoad={()=>setLoaded(true)} sandbox="allow-scripts allow-same-origin allow-presentation" allow="fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="kodik-preview-frame"/></div>
  <div className="row" style={{gap:8,flexWrap:'wrap'}}><button className="btn ghost sm" disabled={!loaded} onClick={()=>send({method:'play'})}>Воспроизвести</button><button className="btn ghost sm" disabled={!loaded} onClick={()=>send({method:'pause'})}>Пауза</button><button className="btn ghost sm" disabled={!loaded} onClick={()=>send({method:'get_time'})}>Проверить позицию</button></div>
  <div className="watch-preview-note" role="status">{!session.confirmed?'Ожидаю подтверждения серии и озвучки от iframe.':cp?'Позиция '+Math.floor(cp.position)+' / '+Math.floor(cp.duration)+' сек · наблюдаемое покрытие '+Math.floor(cp.covered/cp.duration*100)+'%'+(session.ended?' · завершение зафиксировано':''):'Серия и озвучка подтверждены; ожидаю время и длительность.'}</div>
  {cp?<progress max={100} value={Math.min(100,100*cp.covered/cp.duration)} aria-label="Наблюдаемое покрытие просмотра"/>:null}
 </div>;
}
export function KodikPreview({animeId,episode}:{animeId:number;episode:number}){
 const [catalog,setCatalog]=useState<PlaybackCatalog|null>(null),[source,setSource]=useState<Source|null>(null),[track,setTrack]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const generation=useRef(0);useEffect(()=>()=>{generation.current++;},[]);
 const tracks=catalog?.state==='available'?catalog.episodes.find(e=>e.number===episode)?.tracks??[]:[];
 const load=async()=>{const n=++generation.current;setBusy(true);setError('');setSource(null);setTrack('');try{const c=await api.get<PlaybackCatalog>('/api/playback/preview-catalog/'+animeId);if(n===generation.current)setCatalog(c);}catch{if(n===generation.current)setError('Не удалось загрузить каталог. Нужен локальный аккаунт администратора.');}finally{if(n===generation.current)setBusy(false);}};
 const open=async()=>{if(!track||!tracks.some(t=>t.id===track))return;const n=++generation.current;setBusy(true);setError('');setSource(null);try{const raw=await api.get<PlaybackSource>('/api/playback/preview-source/'+animeId+'?episode='+episode+'&track='+encodeURIComponent(track));if(n!==generation.current)return;const s=safeSource(raw,animeId,episode,track);if(s)setSource(s);else setError(raw.state==='disabled'?'Локальный просмотр не разрешён в настройках.':'Выбранный разрешённый источник недоступен.');}catch{if(n===generation.current)setError('Не удалось открыть источник.');}finally{if(n===generation.current)setBusy(false);}};
 return <section className="card col" style={{padding:18,gap:12}}>
  <div className="row" style={{justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><h2 className="h3">Тест официального плеера</h2><button className="btn ghost sm" disabled={busy} onClick={load}>{catalog?'Обновить озвучки':'Загрузить озвучки'}</button></div>
  {catalog?.state==='disabled'?<p className="muted">Каталог отключён в локальных настройках.</p>:catalog?.state==='unavailable'?<p className="muted">Каталог недоступен.</p>:null}
  {catalog?.state==='available'?tracks.length?<div className="row" style={{gap:8,flexWrap:'wrap'}}><label className="col grow" style={{gap:4}}>Озвучка для серии {episode}<select className="field" disabled={busy} value={track} onChange={e=>{setTrack(e.target.value);setSource(null);setError('');}}><option value="">Выбрать озвучку</option>{tracks.map(t=><option key={t.id} value={t.id}>{t.label} · {t.kind==='sub'?'субтитры':'озвучка'}</option>)}</select></label><button className="btn primary" disabled={!track||busy} onClick={open}>Открыть плеер</button>{source?<button className="btn ghost" onClick={()=>setSource(null)}>Закрыть</button>:null}</div>:<p className="muted">Для этой серии нет доступных озвучек.</p>:null}
  {error?<p className="err" role="alert">{error}</p>:null}
  {source?<IframePlayer key={source.url+':'+source.trackId} source={source}/>:null}
  <span className="watch-preview-note">Только локальный тест разрешённого материала. История аккаунта не меняется.</span>
 </section>;
}
