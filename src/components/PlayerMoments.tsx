import {useEffect,useRef,useState} from 'react';
import {MOMENT_EMOJI,MOMENT_LABEL,type MomentEmoji,type MomentsPage} from '../../shared/communityPlus';
import {api,ApiError} from '../lib/api';
const clock=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
export function PlayerMoments({animeId,episode,duration,position,onSeek}:{animeId:number;episode:number;duration:number;position:number;onSeek:(t:number)=>void}){
 const [page,setPage]=useState<MomentsPage|null>(null),[open,setOpen]=useState(false),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const token=useRef(0),inFlight=useRef(false);
 const path='/api/anime/'+animeId+'/moments';
 useEffect(()=>{const n=++token.current;setPage(null);setOpen(false);setNotice('');setBusy(false);inFlight.current=false;
  api.get<MomentsPage>(path+'?episode='+episode).then(r=>{if(n===token.current&&r.episode===episode)setPage(r);}).catch(()=>{});
  return()=>{token.current++;};
 },[animeId,episode,path]);
 const [selectedSec,setSelectedSec]=useState(0);
 async function react(emoji:MomentEmoji){
  if(inFlight.current)return;inFlight.current=true;setBusy(true);setNotice('');
  const n=token.current,sec=selectedSec;
  const mine=page?.items.find(i=>i.sec===sec)?.mine;
  try{await api.put(path,{episode,sec,emoji:mine===emoji?null:emoji});const r=await api.get<MomentsPage>(path+'?episode='+episode);if(n===token.current){setPage(r);setOpen(false);}}
  catch(e){if(n===token.current)setNotice(e instanceof ApiError&&e.status===403?'Отметь серию просмотренной, чтобы оставить реакцию.':e instanceof ApiError&&e.status===401?'Войди, чтобы оставить реакцию.':'Не удалось сохранить реакцию.');}
  finally{if(n===token.current){inFlight.current=false;setBusy(false);}}
 }
 return <div className="watch-moments">
  {page?.items.length?<div className="watch-moment-line" aria-label="Шкала моментов серии">
   <div className="watch-moment-track"><i style={{width:Math.min(100,100*position/duration)+'%'}}/></div>
   {(page?.items??[]).filter(m=>m.sec>=0&&m.sec<=duration).map(m=><button type="button" className="watch-moment-mark" key={m.sec} style={{left:Math.max(1,Math.min(99,100*m.sec/duration))+'%'}} title={clock(m.sec)+' · '+MOMENT_LABEL[m.top]+' · '+m.total} aria-label={clock(m.sec)+' '+MOMENT_LABEL[m.top]} onClick={()=>onSeek(m.sec)}>{m.top}</button>)}
  </div>:null}
  <div className="watch-moment-actions">
   <button type="button" className="watch-top-button" aria-expanded={open} onClick={()=>{setSelectedSec(Math.floor(Math.max(0,position)/10)*10);setOpen(v=>!v);setNotice('');}}>☺ Реакция</button>
   {open?<div className="watch-moment-picker"><small className="muted">{clock(selectedSec)}</small>{MOMENT_EMOJI.map(e=><button key={e} type="button" disabled={busy} aria-label={MOMENT_LABEL[e]} aria-pressed={page?.items.find(m=>m.sec===selectedSec)?.mine===e} onClick={()=>void react(e)}>{e}</button>)}</div>:null}
  </div>
  {notice?<small role="status">{notice}</small>:null}
 </div>;
}
