import {useEffect,useRef,useState} from 'react';
import {api,ApiError} from './api';
import {useRoomSound} from './roomSound';
import {roomPosition,type Room,type RoomState,type RoomPause,type RoomMessage,type RoomWait} from '../../shared/communityPlus';
export type RoomSync={room:Room;offset:number;revision:number};
type Patch=Partial<Pick<RoomState,'episode'|'playing'|'position'>>;
export function usePlayerRoom(code:string|null,animeId:number|null,onEpisode?:(ep:number)=>void){
 const [sync,setSync]=useState<RoomSync|null>(null),[notice,setNotice]=useState(''),[messages,setMessages]=useState<RoomMessage[]>([]),[busy,setBusy]=useState(false);
 const current=useRef<RoomSync|null>(null),select=useRef(onEpisode);select.current=onEpisode;
 const generation=useRef(0),revision=useRef(0),working=useRef(false),refresh=useRef<()=>void>(()=>{});
 useEffect(()=>{
  const g=++generation.current;let stopped=false,timer:number|undefined,after=0,polling=false;current.current=null;setSync(null);setMessages([]);setNotice('');working.current=false;setBusy(false);
  if(!code)return;
  async function poll(){
   if(stopped||polling)return;polling=true;clearTimeout(timer);
   const rev=revision.current;
   try{
    const r=await api.get<Room>('/api/rooms/'+encodeURIComponent(code!)+'?after='+after);
    if(stopped||g!==generation.current)return;
    if(animeId!==null&&r.anime.id!==animeId){setNotice('Комната относится к другому аниме');stopped=true;return;}
    if(r.messages.length){for(const m of r.messages)after=Math.max(after,m.id);setMessages(old=>[...old,...r.messages.filter(m=>!old.some(x=>x.id===m.id))].slice(-300));}
    if(rev===revision.current&&!working.current||r.closed){
     const next={room:r,offset:r.serverNow-Date.now(),revision:rev};const changed=current.current?.room.state.episode!==r.state.episode;current.current=next;setSync(next);if(changed)select.current?.(r.state.episode);setNotice(r.closed?'Комната закрыта':'');
    }
    if(r.closed)stopped=true;
   }catch(e){if(stopped)return;if(e instanceof ApiError&&[410,403,401,404].includes(e.status)){setNotice(e.status===410?'Комната закрыта':'Нет доступа к комнате');current.current=null;setSync(null);stopped=true;return;}setNotice('Связь с комнатой потеряна, повторяем');}
   finally{polling=false;if(!stopped)timer=window.setTimeout(poll,2500);}
  }
  refresh.current=()=>{void poll();};void poll();return()=>{stopped=true;generation.current++;clearTimeout(timer);refresh.current=()=>{};};
 },[code,animeId]);
 async function modify(patch:Patch|null,waiting?:boolean){
  const snap=current.current;
  if(!code||!snap||snap.room.closed||working.current)return;
  const r=snap.room;
  if(waiting===undefined&&(patch===null?(r.state.playing||r.pause.canResume||r.waiting?.byMe||r.pause.requested):(r.waiting?.count||!r.state.playing&&!r.pause.canResume||!r.host&&(patch.playing===undefined||patch.playing===r.state.playing))))return;
  revision.current++;working.current=true;setBusy(true);const g=generation.current;
  try{
   const path='/api/rooms/'+encodeURIComponent(code);
   const result=waiting!==undefined?await api.put<{state:RoomState;pause:RoomPause;waiting:RoomWait}>(path+'/wait',{waiting,episode:r.state.episode,expectedStateAt:r.state.stateAt}):patch===null?await api.post<{pause:RoomPause}>(path+'/resume-request',{expectedStateAt:r.state.stateAt}):await api.put<{state:RoomState;pause:RoomPause}>(path+'/state',{...patch,expectedStateAt:r.state.stateAt});
   if(g!==generation.current)return;
   if(current.current&&!current.current.room.closed){const next={...current.current,room:{...current.current.room,...result},revision:revision.current};const changed=current.current.room.state.episode!==next.room.state.episode;current.current=next;setSync(next);if(changed)select.current?.(next.room.state.episode);}
   setNotice('');
  }catch(e){if(g===generation.current){setNotice(e instanceof ApiError&&e.status===403?'Продолжить может участник, поставивший на паузу':e instanceof ApiError&&e.status===410?'Комната закрыта':'Состояние комнаты изменилось, обновляем');}}
  finally{if(g===generation.current){working.current=false;setBusy(false);refresh.current();}}
 }
 const sound=useRoomSound(code,sync?.room);
 return {sync,notice,sound,publish:(patch:Patch)=>modify(patch),requestResume:()=>modify(null),reportWait:(waiting:boolean)=>modify(null,waiting),messages,busy,reload:()=>refresh.current()};
}
export type PlayerRoomControl=ReturnType<typeof usePlayerRoom>;
export const syncedPosition=(s:RoomSync)=>roomPosition(s.room.state,Date.now()+s.offset);
