import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SocialIdentity,SocialMe,SocialSettings,SocialStats } from '../../shared/social';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { ErrorBox,Skeleton,useLoad,useToast } from '../components/ui';
import './social.css';
export function SocialStatsPanel({stats}:{stats:SocialStats}){
 return <div className="col" style={{gap:12}}><div className="social-metrics">{[['Завершено тайтлов',stats.completed],['Засчитано серий',stats.episodes],['Оценено тайтлов',stats.rated]].map(([name,n])=><div key={name}><span className="muted">{name}</span><strong>{n}</strong></div>)}</div>{stats.achievements.length?<div className="col" style={{gap:8}}><h3 className="h3">Достижения</h3><div className="row" style={{gap:8,flexWrap:'wrap'}}>{stats.achievements.map(a=><span key={a} className="chip accent">{a}</span>)}</div></div>:null}</div>
}
function ProfileLink({p}:{p:SocialIdentity&{mutual?:boolean}}){return <Link to={'/u/'+p.handle} className="card lift row social-person"><span className="social-avatar" aria-hidden="true">{Array.from(p.displayName)[0]?.toUpperCase()||'N'}</span><div className="grow col" style={{minWidth:0,gap:4}}><strong className="ellipsis">{p.displayName}</strong><span className="muted ellipsis">@{p.handle}</span>{p.mutual?<span className="muted">Взаимная подписка</span>:null}</div><span aria-hidden="true">→</span></Link>}
const defaults={handle:'',displayName:'',enabled:false,showStats:false,compareTaste:false,moderated:false};
function ProfileEditor({data,onSave}:{data:SocialMe;onSave:(d:SocialMe)=>void}){
 const [form,setForm]=useState<SocialSettings>(data.profile??defaults),[busy,setBusy]=useState(false),toast=useToast();
 const save=async()=>{setBusy(true);try{const x=await api.put<SocialMe>('/api/social/me',form);onSave(x);setForm(x.profile??defaults);toast('Настройки профиля сохранены');}catch(e){toast(e instanceof Error?e.message:'Ошибка сохранения');}finally{setBusy(false);}};
 return <section className="card col social-card"><h2 className="h3">Мой публичный профиль</h2>
 {form.moderated?<p className="err">Профиль скрыт модератором. Публичные топы не видны.</p>:null}
 <p className="muted">По умолчанию аккаунты закрыты. Выбери отдельный публичный псевдоним и имя. Логин, Telegram, оценки по отдельным тайтлам и история не раскрываются.</p>
 <form className="col" style={{gap:12}} onSubmit={e=>{e.preventDefault();void save();}}>
 <div className="social-fields"><label className="col" style={{gap:6}}>Псевдоним<input className="field" value={form.handle} disabled={busy||form.moderated} placeholder="moonrise" required minLength={3} maxLength={24} pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{2,23}" onChange={e=>setForm({...form,handle:e.target.value})}/></label><label className="col" style={{gap:6}}>Публичное имя<input className="field" value={form.displayName} disabled={busy||form.moderated} required maxLength={40} onChange={e=>setForm({...form,displayName:e.target.value})}/></label></div>
 <label className="row social-check"><input type="checkbox" checked={form.enabled} disabled={busy||form.moderated} onChange={e=>setForm({...form,enabled:e.target.checked})}/>Сделать профиль доступным всем, включая гостей</label>
 <label className="row social-check"><input type="checkbox" checked={form.showStats} disabled={busy||form.moderated||!form.enabled} onChange={e=>setForm({...form,showStats:e.target.checked})}/>Показывать счётчики и достижения</label>
 <label className="row social-check"><input type="checkbox" checked={form.compareTaste} disabled={busy||form.moderated||!form.enabled} onChange={e=>setForm({...form,compareTaste:e.target.checked})}/>Разрешить приблизительное сравнение вкусов с согласившимися пользователями</label>
 <p className="muted" style={{fontSize:13}}>Отключение профиля также снимает опубликованные топы с публикации. Оригинальные топы сохраняются. Публичная информация может быть скопирована другими.</p>
 <div className="row" style={{gap:10,flexWrap:'wrap'}}><button className="btn primary sm" disabled={busy||form.moderated}>{busy?'Сохраняю…':'Сохранить'}</button>{data.profile?.enabled&&!data.profile.moderated?<Link className="btn ghost sm" to={'/u/'+data.profile.handle}>Открыть профиль</Link>:null}</div></form></section>
}
export default function Community(){
 const {user,ready}=useAuth(),toast=useToast();
 const [q,setQ]=useState(''),[search,setSearch]=useState('');
 const directory=useLoad(()=>api.get<{items:SocialIdentity[];nextCursor?:string|null}>('/api/social/discover?q='+encodeURIComponent(search)),[search]);
 const [moreBusy,setMoreBusy]=useState(false);
 const loadMore=async()=>{const after=directory.data?.nextCursor;if(!after)return;setMoreBusy(true);try{const r=await api.get<{items:SocialIdentity[];nextCursor?:string|null}>('/api/social/discover?q='+encodeURIComponent(search)+'&after='+encodeURIComponent(after));directory.setData(d=>d?{items:[...d.items,...r.items.filter(x=>!d.items.some(y=>y.handle===x.handle))],nextCursor:r.nextCursor??null}:r);}catch(e){toast(e instanceof Error?e.message:'Не удалось загрузить');}finally{setMoreBusy(false);}};
 const mine=useLoad(()=>user?api.get<SocialMe>('/api/social/me'):Promise.resolve(null),[user?.id]);
 const [busy,setBusy]=useState(false);
 const unblock=async(key:string)=>{setBusy(true);try{await api.del('/api/social/blocks/'+encodeURIComponent(key));mine.reload();}catch(e){toast(e instanceof Error?e.message:'Не удалось снять блокировку');}finally{setBusy(false);}};
 return <main className="wrap col social-page"><div><h1 className="h1">Сообщество</h1><p className="muted">Публичные профили, подписки и аниме-топы.</p></div>
 {ready&&user?<>{mine.error?<ErrorBox text={mine.error} retry={mine.reload}/>:null}{mine.loading&&!mine.data?<Skeleton h={240} r={20}/>:null}{mine.data?<><div className="social-two"><ProfileEditor key={user.id} data={mine.data} onSave={d=>mine.setData(()=>d)}/><section className="card col social-card"><h2 className="h3">Мои достижения</h2><SocialStatsPanel stats={mine.data.stats}/></section></div>
 {mine.data.following.length?<section className="col" style={{gap:10}}><h2 className="h3">Подписки и друзья</h2><div className="social-people">{mine.data.following.map(p=><ProfileLink key={p.handle} p={p}/>)}</div></section>:null}
 {mine.data.blocked.length?<section className="card col social-card"><h2 className="h3">Блокировки взаимодействия</h2>{mine.data.blocked.map(p=><div key={p.blockKey} className="row" style={{justifyContent:'space-between'}}><span>{p.displayName} · @{p.handle}</span><button className="btn ghost sm" disabled={busy} onClick={()=>unblock(p.blockKey)}>Снять блокировку</button></div>)}</section>:null}</>:null}</>:<Link className="btn ghost" style={{alignSelf:'flex-start'}} to="/login?next=%2Fcommunity">Войти, чтобы создать свой профиль</Link>}
 <section className="col" style={{gap:12}}><div className="row social-heading"><h2 className="h3">Открытые профили</h2><form className="row" style={{gap:8}} onSubmit={e=>{e.preventDefault();setSearch(q.trim());}}><input className="field" aria-label="Поиск пользователей" maxLength={40} placeholder="Псевдоним или имя" value={q} onChange={e=>setQ(e.target.value)}/><button className="btn ghost sm" disabled={q.trim().length===1}>Найти</button></form></div>
 {directory.error?<ErrorBox text={directory.error} retry={directory.reload}/>:null}{directory.loading&&!directory.data?<Skeleton h={120} r={20}/>:null}{directory.data&&!directory.data.items.length?<div className="empty dashed">Публичные профили не найдены.</div>:null}<div className="social-people">{directory.data?.items.map(p=><ProfileLink key={p.handle} p={p}/>)}</div>{directory.data?.nextCursor?<button className="btn ghost" style={{alignSelf:'center'}} disabled={moreBusy} onClick={loadMore}>{moreBusy?'Загружаю…':'Показать ещё'}</button>:null}</section></main>
}
