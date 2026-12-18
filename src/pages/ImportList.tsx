import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnimeCard,Top100Item } from '../../shared/types';
import { STATUS_LABEL } from '../../shared/types';
import { parseListFile } from '../lib/importFile';
import { api } from '../lib/api';
import { Poster,useLoad } from '../components/ui';
type Preview=Awaited<ReturnType<typeof parseListFile>>;
export default function ImportList(){
  const [preview,setPreview]=useState<Preview|null>(null),[index,setIndex]=useState(0),[query,setQuery]=useState(''),[candidates,setCandidates]=useState<AnimeCard[]>([]);
  const [outcomes,setOutcomes]=useState<Record<number,'imported'|'exists'>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[searched,setSearched]=useState(false);
  const archive=useLoad(()=>api.get<{items:Top100Item[]}>('/api/top100'),[]);
  const item=preview?.items[index];
  const hits=item&&item.source!=='shikimori'?(archive.data?.items??[]).filter(a=>a.malId===item.externalId):[];
  const known=hits.length===1?hits[0]:null;
  const done=Object.values(outcomes);
  const selectRow=(i:number)=>{if(!preview||i<0||i>=preview.items.length||busy)return;setIndex(i);setQuery(preview.items[i].title);setCandidates([]);setError('');setSearched(false);};
  const read=async(f:File)=>{setBusy(true);setPreview(null);setError('');setCandidates([]);setSearched(false);try{const p=await parseListFile(f);setPreview(p);setIndex(0);setQuery(p.items[0]?.title??'');setOutcomes({});}catch(e){setError(e instanceof Error?e.message:'Не удалось прочитать список');}finally{setBusy(false);}};
  const search=async()=>{if(query.trim().length<2||busy)return;setBusy(true);setError('');setCandidates([]);try{const x=await api.get<{items:AnimeCard[]}>('/api/anime/search?q='+encodeURIComponent(query.trim())+'&limit=12');setCandidates(x.items);setSearched(true);}catch(e){setError(e instanceof Error?e.message:'Не удалось найти тайтл');}finally{setBusy(false);}};
  const apply=async(anime:Pick<AnimeCard,'id'>)=>{if(!item||busy||outcomes[index])return;setBusy(true);setError('');try{const r=await api.post<{state:'imported'|'exists'}>('/api/personal/import-entry',{...item,animeId:anime.id});setOutcomes(old=>({...old,[index]:r.state}));setCandidates([]);}catch(e){setError(e instanceof Error?e.message:'Ошибка импорта');}finally{setBusy(false);}};
  return <main className="wrap col" style={{gap:20,maxWidth:1000}}>
    <Link className="link" to="/settings">← Настройки</Link><h1 className="h1">Импорт списка аниме</h1>
    <section className="card col" style={{padding:22,gap:12}}><strong>Выбери экспортированный файл</strong><p className="muted">Поддерживаются MyAnimeList (.xml, .xml.gz), Shikimori (.json) и совместимый AniList JSON с MAL ID. Файл читается в браузере; в аккаунт отправляется только выбранная запись. Существующие тайтлы не заменяются.</p><input type="file" accept=".xml,.gz,.json,application/json,text/xml" aria-label="Файл списка аниме" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void read(f);}}/></section>
    {error?<p className="err" role="alert">{error}</p>:null}
    {preview?<section className="card col" style={{padding:22,gap:14}}><h2 className="h3">{preview.format}</h2><div className="row" style={{gap:16,flexWrap:'wrap'}}><span>Готово к сопоставлению: {preview.items.length}</span><span className="muted">Пропущено/дубли: {preview.ignored}</span><span className="muted">Импортировано: {done.filter(x=>x==='imported').length}</span><span className="muted">Уже в трекере: {done.filter(x=>x==='exists').length}</span></div>
      {!item?<div className="empty">Нет корректных записей с внешним ID.</div>:<>
        <div className="row" style={{gap:10}}><button className="btn ghost sm" disabled={busy||index===0} onClick={()=>selectRow(index-1)}>←</button><select className="field grow" aria-label="Запись списка" disabled={busy} value={index} onChange={e=>selectRow(Number(e.target.value))}>{preview.items.map((x,i)=><option value={i} key={x.source+':'+x.externalId}>{i+1}. {x.title}{outcomes[i]?' ✓':''}</option>)}</select><button className="btn ghost sm" disabled={busy||index===preview.items.length-1} onClick={()=>selectRow(index+1)}>→</button></div>
        <h3 className="h3">{item.title}</h3><span className="muted">{STATUS_LABEL[item.status]} · {item.episode} серий · {item.score?'оценка '+item.score:'Без оценки'} · {item.source==='shikimori'?'Shikimori':'MAL'} ID {item.externalId}</span>
        {outcomes[index]?<div className="chip green">{outcomes[index]==='imported'?'Добавлено':'Уже есть, оставлено без изменений'}</div>:<>
          {known?<div className="row" style={{gap:12,padding:12,borderRadius:12,background:'var(--pill)'}}><Poster src={known.poster} alt="" style={{width:44,borderRadius:6}}/><div className="grow"><strong>{known.title}</strong><div className="muted">Совпадение MAL ID в архиве Nya Anime</div></div><button className="btn ghost sm" disabled={busy} onClick={()=>apply(known)}>Сверить ID и добавить</button></div>:null}
          <form className="row" style={{gap:8}} onSubmit={e=>{e.preventDefault();void search();}}><input className="field grow" aria-label="Поиск совпадения" value={query} disabled={busy} onChange={e=>setQuery(e.target.value)}/><button className="btn primary sm" disabled={busy||query.trim().length<2}>Найти в каталоге</button></form>
          {searched&&!candidates.length&&!busy?<p className="muted">Совпадений нет. Попробуй другое название или перейди к следующей записи.</p>:null}
          {candidates.map(a=><div key={a.id} className="row" style={{gap:12,padding:8,borderRadius:12,background:'var(--pill)'}}><Poster src={a.poster} alt="" style={{width:44,borderRadius:6}}/><div className="grow"><Link to={'/anime/'+a.url} target="_blank" className="link">{a.title}</Link><p className="muted">{[a.year,a.kind,a.episodes?.count? a.episodes.count+' серий':null].filter(Boolean).join(' · ')}</p></div><button className="btn ghost sm" disabled={busy} onClick={()=>apply(a)}>Сверить ID и добавить</button></div>)}
        </>}
        <span className="muted" style={{fontSize:13}}>Исторические даты просмотренных серий не импортируются: Nya Wrapped не будет считать их просмотренными сегодня. Уведомления для перенесённых тайтлов выключены.</span>
      </>}
    </section>:null}
  </main>
}
