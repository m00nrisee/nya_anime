import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnimeCard } from '../../shared/types';
import { api } from '../lib/api';
import { Poster } from './ui';
export default function StorySearch(){
 const [description,setDescription]=useState(''),[busy,setBusy]=useState(false),[items,setItems]=useState<AnimeCard[]|null>(null),[error,setError]=useState('');
 const find=async()=>{if(busy||description.trim().length<10)return;setBusy(true);setItems(null);setError('');try{const r=await api.post<{items:AnimeCard[]}>('/api/personal/story-search',{description});setItems(r.items);}catch(e){setError(e instanceof Error?e.message:'Не удалось выполнить поиск');}finally{setBusy(false);}};
 return <section className="card col" style={{gap:12,padding:20}}>
   <h2 className="h3">Найти аниме по сюжету</h2><p className="muted" style={{fontSize:14}}>Опиши то, что помнишь: героя, мир, необычную сцену. ИИ предложит названия, а сайт покажет найденные карточки каталога.</p>
   <form className="col" style={{gap:8}} onSubmit={e=>{e.preventDefault();void find();}}><textarea className="field" style={{width:'100%',minHeight:88,padding:12,resize:'vertical'}} maxLength={500} value={description} onChange={e=>setDescription(e.target.value)} disabled={busy} placeholder="Например, герой попадает в игровой мир и начинает проходить испытания…" aria-label="Описание сюжета"/><div className="row" style={{justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><small className="muted">Описание отправляется ИИ-провайдеру; не вводи личные данные. {description.length}/500</small><button className="btn primary sm" disabled={busy||description.trim().length<10}>{busy?'Ищу…':'Найти'}</button></div></form>
   {error?<p role="alert" className="err">{error}</p>:null}{items!==null?<><p className="muted" style={{fontSize:14}}>{items.length?'Возможные совпадения (не подтверждённая идентификация).':'Не удалось найти совпадение. Попробуй уточнить описание.'}</p><div className="personal-cards">{items.map(a=><Link key={a.id} to={'/anime/'+a.url} className="card lift personal-rec"><Poster src={a.poster} alt="" style={{width:'100%',aspectRatio:'2/3',borderRadius:10,objectFit:'cover'}}/><strong className="clamp2">{a.title}</strong><span className="muted">{[a.year,a.kind].filter(Boolean).join(' · ')}</span></Link>)}</div></>:null}
 </section>
}
