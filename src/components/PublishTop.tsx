import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SocialMe } from '../../shared/social';
import { api } from '../lib/api';
import { ErrorBox,useLoad,useToast } from './ui';
export function PublishTop({topId}:{topId:number}){
 const r=useLoad(()=>api.get<SocialMe>('/api/social/me'),[topId]),toast=useToast(),[open,setOpen]=useState(false),[name,setName]=useState(''),[busy,setBusy]=useState(false);
 const published=r.data?.published.includes(topId);
 const active=r.data?.profile?.enabled&&!r.data.profile.moderated;
 const save=async()=>{setBusy(true);try{await api.post('/api/social/tops/'+topId,{name});r.reload();setOpen(false);setName('');toast('Топ опубликован');}catch(e){toast(e instanceof Error?e.message:'Не удалось опубликовать');}finally{setBusy(false);}};
 const remove=async()=>{setBusy(true);try{await api.del('/api/social/tops/'+topId);r.reload();setOpen(false);toast('Топ скрыт');}catch(e){toast(e instanceof Error?e.message:'Не удалось скрыть');}finally{setBusy(false);}};
 return <section className="card col" style={{padding:16,gap:10}}><div className="row" style={{gap:10,flexWrap:'wrap'}}><strong>Публичный топ</strong>{r.data?<span className="muted">{published?'Опубликован':'Не опубликован'}</span>:null}{active?<><button className="btn ghost sm" disabled={busy||r.loading} onClick={()=>setOpen(!open)}>{published?'Обновить публикацию':'Опубликовать'}</button>{published?<><button className="btn ghost sm" disabled={busy||r.loading} onClick={remove}>Скрыть</button><Link to={'/u/'+r.data?.profile?.handle} className="link">Открыть профиль</Link></>:null}</>:r.data?<Link className="link" to="/community">Настроить публичный профиль</Link>:null}</div>
 {r.error?<ErrorBox text={r.error} retry={r.reload}/>:null}
 {open&&active?<form className="col" style={{gap:8}} onSubmit={e=>{e.preventDefault();void save();}}><label className="col" style={{gap:6}}>Отдельное публичное название<input className="field" value={name} maxLength={60} required disabled={busy} onChange={e=>setName(e.target.value)} placeholder="Например, любимые аниме"/></label><p className="muted" style={{fontSize:13}}>Будет опубликован снимок списка с названиями и порядком. Запрос к ИИ, личные причины и оценки не публикуются. Изменения оригинала не появятся в снимке до явного обновления.</p><div className="row" style={{gap:8}}><button className="btn primary sm" disabled={busy||!name.trim()}>{published?'Обновить снимок':'Опубликовать снимок'}</button><button type="button" className="btn ghost sm" disabled={busy} onClick={()=>setOpen(false)}>Отмена</button></div></form>:null}</section>
}
