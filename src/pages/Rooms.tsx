import {useEffect,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import type {RoomCard} from '../../shared/communityPlus';
import type {AnimeCard} from '../../shared/types';
import {PageHead} from '../components/layout';
import {I,Poster,ErrorBox,Skeleton,useLoad,useToast} from '../components/ui';
import {api,qs} from '../lib/api';
import {useAuth} from '../lib/auth';
import './rooms.css';

export default function Rooms(){
 const {user}=useAuth();
 const nav=useNavigate(),toast=useToast();
 const [query,setQuery]=useState(''),[chosen,setChosen]=useState<AnimeCard|null>(null),[episode,setEpisode]=useState(1);
 const [results,setResults]=useState<AnimeCard[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const rooms=useLoad(()=>user?api.get<{items:RoomCard[]}>('/api/rooms'):Promise.resolve({items:[]}),[user?.id]);
 useEffect(()=>{
  let active=true;setResults([]);setError('');setLoading(false);
  if(chosen||query.trim().length<2||!user)return;
  setLoading(true);
  const timer=window.setTimeout(()=>api.get<{items:AnimeCard[]}>('/api/anime/search'+qs({q:query.trim(),limit:10})).then(r=>{if(active)setResults(r.items);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);}),250);
  return()=>{active=false;clearTimeout(timer);};
 },[query,chosen,user?.id]);
 const max=chosen?Math.max(1,chosen.episodes?.aired||chosen.episodes?.count||1):1;
 async function create(){
  if(!chosen||busy||episode<1||episode>max||!Number.isSafeInteger(episode))return;
  setBusy(true);
  try{const r=await api.post<{code:string}>('/api/rooms',{animeId:chosen.id,episode});nav('/rooms/'+r.code+'?invite=1');}
  catch(e:any){toast({text:e.message,kind:'error'});}finally{setBusy(false);}
 }
 return <main className="wrap rooms-hub">
  <PageHead title="Комнаты" />
  {!user?<div className="card pad col"><p>Войди, чтобы смотреть аниме вместе с друзьями.</p><Link className="btn primary" to="/login?next=/rooms">Войти</Link></div>:<>
   <section className="card pad rooms-create col">
    <h2 className="h2">Создать комнату</h2>
    {chosen?<div className="rooms-anime"><Poster src={chosen.poster} alt="" className="rooms-poster"/><div className="grow"><b>{chosen.title}</b><p className="muted">{chosen.year} · {chosen.kind}</p></div><button className="btn ghost sm" onClick={()=>{setChosen(null);setQuery('');}}>Изменить</button></div>:<>
     <input className="field" aria-label="Найти аниме для просмотра" placeholder="Название аниме" value={query} onChange={e=>setQuery(e.target.value)}/>
     {loading?<Skeleton h={60} r={10}/>:null}
     {error?<p role="alert" className="muted">{error}</p>:null}
     {!loading&&!error&&query.trim().length>=2&&!results.length?<p className="muted">Ничего не найдено</p>:null}
     <div className="rooms-search">{results.map(a=><button key={a.id} className="rooms-anime rooms-result" onClick={()=>{setChosen(a);setEpisode(1);}}><Poster src={a.poster} alt="" className="rooms-poster"/><div className="grow"><b>{a.title}</b><p className="muted">{a.year} · {a.kind}</p></div><I.right size={16}/></button>)}</div>
    </>}
    <form className="rooms-create-controls" onSubmit={e=>{e.preventDefault();void create();}}>
     {chosen?<label className="col">Серия<input className="field" type="number" min={1} max={max} value={episode||''} onChange={e=>setEpisode(Number(e.target.value))} required/></label>:null}
     <button type="submit" className="btn primary" disabled={!chosen||busy||episode<1||episode>max||!Number.isSafeInteger(episode)}>{busy?'Создаём…':'Создать и пригласить друзей'}</button>
    </form>
    {rooms.data?.items.some(r=>r.host)?<small className="muted">При создании новой комнаты твоя предыдущая закроется.</small>:null}
   </section>
   <section className="col">
    <h2 className="h2">Мои комнаты</h2>
    {rooms.error?<ErrorBox text={rooms.error} retry={rooms.reload}/>:null}
    {rooms.loading&&!rooms.data?<Skeleton h={90} r={12}/>:null}
    {rooms.data&&!rooms.data.items.length?<p className="muted">Пока нет активных комнат</p>:null}
    <div className="rooms-list">{rooms.data?.items.map(r=><Link className="card pad rooms-anime" key={r.code} to={'/rooms/'+r.code}><Poster src={r.anime.poster} alt="" className="rooms-poster"/><div className="grow"><b>{r.anime.title}</b><p className="muted">Серия {r.episode} · {r.host?'Твоя комната':'Ты участник'}</p></div><I.right size={16}/></Link>)}</div>
   </section>
  </>}
 </main>;
}
