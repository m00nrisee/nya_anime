import { useState } from 'react';
import type { SocialReport } from '../../shared/social';
import { api } from '../lib/api';
import { useToast } from './ui';
import { useConfirm } from './ds';
const reasons={spam:'Спам',offensive:'Оскорбительный контент',impersonation:'Выдаёт себя за другого',other:'Другое'};
export function SocialModeration(){
 const [items,setItems]=useState<SocialReport[]|null>(null),[busy,setBusy]=useState(false),toast=useToast(),confirm=useConfirm();
 const load=async()=>{setBusy(true);try{setItems((await api.get<{items:SocialReport[]}>('/api/admin/social-reports')).items);}catch(e:any){toast(e.message);}finally{setBusy(false);}};
 const act=async(id:number,action:'hide'|'dismiss'|'restore')=>{setBusy(true);try{await api.post('/api/admin/social-reports/'+id,{action});await load();}catch(e:any){toast(e.message);}finally{setBusy(false);}};
 return <section className="card col" style={{padding:28,gap:16}}><h2 className="h3">Модерация сообщества</h2><button className="btn ghost" disabled={busy} onClick={load}>{items?'Обновить жалобы':'Загрузить жалобы'}</button>{items?.length===0?<p className="muted">Жалоб нет.</p>:null}{items?.map(r=><div key={r.id} className="col" style={{gap:8}}><strong>{r.displayName} (@{r.handle})</strong><span className="muted">{reasons[r.reason]} · {r.state==='open'?'Открыта':r.state==='hidden'?'Скрыт профиль':'Отклонена'}</span><div className="row" style={{gap:8,flexWrap:'wrap'}}>{r.state==='open'?<><button className="btn ghost sm" disabled={busy} onClick={async()=>{if(await confirm({title:'Скрыть профиль?',text:'Публичные копии топов будут удалены.',ok:'Скрыть',danger:true}))void act(r.id,'hide');}}>Скрыть профиль</button><button className="btn ghost sm" disabled={busy} onClick={()=>void act(r.id,'dismiss')}>Отклонить жалобу</button></>:null}{r.moderated?<button className="btn ghost sm" disabled={busy} onClick={()=>void act(r.id,'restore')}>Снять ограничение (профиль останется закрытым)</button>:null}</div></div>)}</section>;
}
