import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { WrappedResult } from '../../shared/personal';
import { api } from '../lib/api';
import { ErrorBox, Poster, Skeleton, useLoad } from '../components/ui';
import '../components/personal.css';
const months=['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
export default function Wrapped() {
  const current=new Date(Date.now()+18000*1000).getUTCFullYear();
  const [year,setYear]=useState(current);
  const r=useLoad(()=>api.get<WrappedResult>('/api/personal/wrapped?year='+year),[year]);
  const data=r.data?.year===year?r.data:null;
  const max=Math.max(1,...(data?.months.map(m=>m.episodes)??[]));
  const dayMap=new Map(data?.days.map(d=>[d.day,d.episodes])??[]);
  const start=Date.UTC(year,0,1), end=Date.UTC(year+1,0,1);
  const padding=(new Date(start).getUTCDay()+6)%7;
  const days=Array.from({length:(end-start)/86400000},(_,i)=>new Date(start+i*86400000).toISOString().slice(0,10));
  return <main className="wrap col" style={{gap:22}}>
    <Link className="link" to="/tracker">← Трекер</Link>
    <div className="row personal-heading"><div><h1 className="h1">Nya Wrapped</h1><p className="muted">Твой год в аниме · по сохранённой истории</p></div><label className="row" style={{gap:8}}>Год <select className="field" value={year} onChange={e=>setYear(Number(e.target.value))} style={{width:110}}>{Array.from({length:current-1999},(_,i)=><option key={current-i}>{current-i}</option>)}</select></label></div>
    {r.error?<ErrorBox text={r.error} retry={r.reload}/>:null}
    {!data&&r.loading?<Skeleton h={340} r={12}/>:null}
    {data?<><div className="wrapped-grid">{[['Тайтлов в истории',data.titles],['Засчитано серий',data.episodes],['Часов по длительности',Math.round(data.minutes/60*10)/10],['Завершено тайтлов',data.completed],['Дней активности',data.activeDays],['Средняя оценка',data.averageScore??'—'],['Пропущено филлеров',data.skippedFillers??'—']].map(([label,value])=><div key={label} className="card wrapped-stat"><span className="muted">{label}</span><strong>{value}</strong></div>)}</div>
    <p className="muted" style={{fontSize:13}}>Время рассчитано по длительности отмеченных серий, включая заставки и филлеры. Повторные отметки одной серии за год не суммируются. «—» означает отсутствие данных, а не ноль. Оценки и статус завершения взяты из текущего трекера.</p>
    {!data.episodes?<div className="empty dashed">За этот год ещё нет записей истории просмотра.</div>:null}
    <div className="wrapped-columns"><section className="card col wrapped-card"><h2 className="h3">Серии по месяцам</h2><div className="wrapped-chart">{data.months.map(m=><div key={m.month} className="wrapped-month"><span className="muted" style={{fontSize:12}}>{m.episodes}</span><div className="wrapped-bar" style={{height:m.episodes?Math.max(3,m.episodes/max*112):2,opacity:m.episodes?1:.2}}/><span className="muted" style={{fontSize:12}}>{months[m.month-1]}</span></div>)}</div></section>
    <section className="card col wrapped-card"><h2 className="h3">Любимые жанры</h2>{data.genres.length?data.genres.map(g=><div className="wrapped-genre" key={g.name}><span>{g.name}</span><span className="muted">{g.count}</span><div className="bar"><i style={{width:g.count/data.genres[0].count*100+'%'}}/></div></div>):<span className="muted">Пока нет данных о жанрах.</span>}</section></div>
    <section className="card col wrapped-card"><h2 className="h3">Активность в течение года</h2><div className="wrapped-heatmap" role="img" aria-label={data.activeDays+' дней активности'}>{Array.from({length:padding},(_,i)=><span key={'pad'+i}/>)}{days.map(day=>{const n=dayMap.get(day)??0;return <span key={day} className="wrapped-day" title={day+' · '+n+' серий'} style={n?{background:'var(--accent)',opacity:Math.min(1,.28+n*.12)}:undefined}/>})}</div></section>
    {data.favorite?<section className="card col wrapped-card"><h2 className="h3">Самая высокая твоя оценка</h2><Link className="wrapped-favorite" to={'/anime/'+data.favorite.url}><Poster src={data.favorite.poster} alt="" style={{width:84,borderRadius:10}}/><div><strong>{data.favorite.title}</strong><p className="muted">Оценка {data.favorite.score} · {data.favorite.episodes} серий</p></div></Link></section>:null}</>:null}
  </main>
}
