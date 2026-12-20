import {useEffect,useRef,useState} from 'react';
import {api,ApiError} from './api';
import {roomPosition,type Room,type RoomState} from '../../shared/communityPlus';
export type RoomSync={room:Room;offset:number;revision:number};
type Patch=Partial<Pick<RoomState,'episode'|'playing'|'position'>>;
export function usePlayerRoom(code:string|null,animeId:number,onEpisode:(ep:number)=>void){
 const [sync,setSync]=useState<RoomSync|null>(null),[notice,setNotice]=useState('');
 const current=useRef<RoomSync|null>(null),select=useRef(onEpisode);select.current=onEpisode;
 const generation=useRef(0),revision=useRef(0),pending=useRef<Patch|null>(null),busy=useRef(false);
 useEffect(()=>{
  const g=++generation.current;let stopped=false,timer:number|undefined,after=0;current.current=null;setSync(null);setNotice('');pending.current=null;busy.current=false;
  if(!code)return;
  async function poll(){
   const rev=revision.current;
   try{
    const r=await api.get<Room>('/api/rooms/'+encodeURIComponent(code!)+'?after='+after);
    if(stopped||g!==generation.current)return;
    for(const m of r.messages)after=Math.max(after,m.id);
    if(r.closed){setNotice('Комната закрыта');current.current=null;setSync(null);return;}
    if(r.anime.id!==animeId){setNotice('Комната относится к другому аниме');return;}
    if(rev===revision.current&&!busy.current){const next={room:r,offset:r.serverNow-Date.now(),revision:rev};const changed=current.current?.room.state.episode!==r.state.episode;current.current=next;setSync(next);if(changed)select.current(r.state.episode);setNotice('');}
   }catch(e){if(stopped)return;if(e instanceof ApiError&&(e.status===410||e.status===403||e.status===401||e.status===404)){setNotice(e.status===410?'Комната закрыта':'Нет доступа к комнате');current.current=null;setSync(null);return;}setNotice('Связь с комнатой потеряна, повторяем');}
   if(!stopped)timer=window.setTimeout(poll,2500);
  }
  void poll();return()=>{stopped=true;generation.current++;if(timer!==undefined)clearTimeout(timer);};
 },[code,animeId]);
 async function publish(patch:Patch){
  if(!code||!current.current?.room.host)return;
  revision.current++;pending.current={...pending.current,...patch};
  if(busy.current)return;
  busy.current=true;const g=generation.current;
  try{while(pending.current&&g===generation.current){
   const body=pending.current;pending.current=null;
   const result=await api.put<{state:RoomState}>('/api/rooms/'+encodeURIComponent(code)+'/state',body);
   if(g!==generation.current)return;
   if(current.current&&result.state){const next:RoomSync={...current.current,room:{...current.current.room,state:result.state},revision:revision.current};current.current=next;setSync(next);}
  }}catch(e){if(g===generation.current){pending.current=null;if(e instanceof ApiError&&e.status===403){setNotice('Только хост управляет комнатой');if(current.current){current.current={...current.current,room:{...current.current.room,host:false}};setSync(current.current);}}else if(e instanceof ApiError&&e.status===410){current.current=null;setSync(null);setNotice('Комната закрыта');}else setNotice('Не удалось отправить состояние комнаты');}}
  finally{if(g===generation.current)busy.current=false;}
 }
 return {sync,notice,publish};
}
export const syncedPosition=(s:RoomSync)=>roomPosition(s.room.state,Date.now()+s.offset);
