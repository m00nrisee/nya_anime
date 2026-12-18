import { useState } from 'react';
import type { AnimeFull } from '../../shared/types';
import type { EncyclopediaResult,FactKind } from '../../shared/encyclopedia';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
const GROUPS:[FactKind,string][]=[['character','Персонажи'],['voice','Актёры озвучивания'],['director','Режиссёры'],['production','Производство']];
export function AnimeEncyclopedia({anime}:{anime:AnimeFull}){
  const {user}=useAuth();
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[data,setData]=useState<EncyclopediaResult|null>(null);
  const load=async()=>{setBusy(true);try{setData(await api.get<EncyclopediaResult>('/api/anime/'+anime.id+'/encyclopedia'));}catch{setData({state:'unavailable',workId:null,facts:[]});}finally{setBusy(false);}};
  const expand=()=>{setOpen(!open);if(!open&&!busy&&!data&&user&&anime.malId)void load();};
  return <section className="card col" style={{gap:14,padding:20}}>
    <div className="row" style={{justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><h2 className="h3">Энциклопедия</h2><button className="btn ghost sm" aria-expanded={open} onClick={expand}>{open?'Скрыть':'Показать персонажей и создателей'}</button></div>
    {anime.studios.length?<div className="row" style={{gap:8,flexWrap:'wrap'}}><span className="muted">Студии:</span>{anime.studios.map((s,i)=><span className="chip" key={s+i}>{s}</span>)}</div>:null}
    {open?<div className="col" style={{gap:14}}>
      <span className="muted" style={{fontSize:13}}>Имена персонажей и роли могут содержать спойлеры. Состав неполный; сведения не реконструируются по догадкам.</span>
      {!user?<p className="muted">Войди в аккаунт, чтобы загрузить уточнённые данные.</p>:!anime.malId?<p className="muted">Нет проверенного внешнего ID для этой версии.</p>:busy?<p role="status" className="muted">Загружаю данные…</p>:data?.state==='unavailable'?<div className="row"><span className="muted">Источник временно недоступен.</span><button className="link" onClick={load}>Повторить</button></div>:data?.state==='ambiguous'?<span className="muted">Сопоставление неоднозначно, данные скрыты.</span>:data?.state==='no_data'?<span className="muted">У источника пока нет сведений об этом тайтле.</span>:null}
      {data?.state==='available'?GROUPS.map(([kind,name])=>{const items=data.facts.filter(x=>x.kind===kind);return items.length?<div key={kind} className="col" style={{gap:8}}><h3 style={{fontSize:16}}>{name}</h3><div className="row" style={{flexWrap:'wrap',gap:8}}>{items.map(f=><a key={f.id+':'+(f.role?.id??'')} className="chip" href={'https://www.wikidata.org/wiki/'+f.id} target="_blank" rel="noreferrer">{f.name}{f.role?' · '+f.role.name:''}</a>)}</div></div>:null;}):null}
      <div className="row" style={{gap:12,flexWrap:'wrap'}}>{anime.malId?<a className="link" href={'https://myanimelist.net/anime/'+anime.malId+'/characters'} target="_blank" rel="noreferrer">Персонажи на MyAnimeList ↗</a>:null}{anime.shikimoriId?<a className="link" href={'https://shikimori.one/animes/'+anime.shikimoriId+'/characters'} target="_blank" rel="noreferrer">Shikimori ↗</a>:null}{data?.workId?<a className="link" href={'https://www.wikidata.org/wiki/'+data.workId} target="_blank" rel="noreferrer">Источник: Wikidata (CC0) ↗</a>:null}</div>
    </div>:null}
  </section>
}
