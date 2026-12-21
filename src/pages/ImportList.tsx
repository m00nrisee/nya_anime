import { Link } from 'react-router-dom';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHead } from '../components/layout';
import type { Status } from '../../shared/types';
import { STATUS_ORDER } from '../../shared/types';
import { qs } from '../lib/api';
import { useToast } from '../components/ui';
import type { AnimeCard,Top100Item } from '../../shared/types';
import type { RemoteItem, YummyActivitySummary } from '../../shared/importing';
import { fmtMin } from '../components/ActivityCalendar';
import { STATUS_LABEL } from '../../shared/types';
import { parseListFile } from '../lib/importFile';
import { api } from '../lib/api';
import { I,Poster,useLoad } from '../components/ui';
import { Checkbox, FilePick, RadioCards, Select, Toggle, useConfirm } from '../components/ds';
type Preview=Awaited<ReturnType<typeof parseListFile>>;
export function FileImport({ onBulk }: { onBulk: (items: RemoteItem[]) => void }){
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
  return <div className="col" style={{gap:20}}>
    <section className="card col" style={{padding:22,gap:12}}><strong>Выбери экспортированный файл</strong><p className="muted">Поддерживаются MyAnimeList (.xml, .xml.gz), Shikimori (.json) и совместимый AniList JSON с MAL ID. Файл читается в браузере; в аккаунт отправляется только выбранная запись. Существующие тайтлы не заменяются.</p><FilePick accept=".xml,.gz,.json,application/json,text/xml" disabled={busy} onFile={f=>void read(f)}><I.upload size={20}/><span><b style={{color:'var(--text)'}}>Выбрать файл</b> или перетащить сюда</span><span className="faint" style={{fontSize:12}}>.xml, .xml.gz или .json</span></FilePick></section>
    {error?<p className="err" role="alert">{error}</p>:null}
    {preview&&preview.items.length?<section className="set-card" style={{flexDirection:'row',alignItems:'center',gap:14,flexWrap:'wrap'}}><span className="set-ico"><I.sparkle size={18}/></span><span className="grow col" style={{gap:2}}><b>Импортировать всё автоматически</b><span className="faint" style={{fontSize:13}}>{preview.items.length} записей сопоставятся с каталогом по MAL ID — вручную останутся только ненайденные</span></span><button className="btn primary sm" disabled={busy} onClick={()=>onBulk(preview.items.map(x=>({externalId:x.externalId,title:x.title,titleRu:null,status:x.status,episode:x.episode,score:x.score,total:null})))}>Начать</button></section>:null}
    {preview?<section className="card col" style={{padding:22,gap:14}}><h2 className="h3">{preview.format} — по одной записи</h2><div className="row" style={{gap:16,flexWrap:'wrap'}}><span>Готово к сопоставлению: {preview.items.length}</span><span className="muted">Пропущено/дубли: {preview.ignored}</span><span className="muted">Импортировано: {done.filter(x=>x==='imported').length}</span><span className="muted">Уже в трекере: {done.filter(x=>x==='exists').length}</span></div>
      {!item?<div className="empty">Нет корректных записей с внешним ID.</div>:<>
        <div className="row" style={{gap:10}}><button className="btn ghost sm" disabled={busy||index===0} onClick={()=>selectRow(index-1)}><I.left size={15}/></button><Select<number> label="Запись списка" search block disabled={busy} value={index} onChange={selectRow} style={{flex:1,minWidth:0}} options={preview.items.map((x,i)=>({value:i,label:`${i+1}. ${x.title}`,hint:outcomes[i]?(outcomes[i]==='imported'?'добавлено':'уже в трекере'):undefined,text:x.title}))}/><button className="btn ghost sm" disabled={busy||index===preview.items.length-1} onClick={()=>selectRow(index+1)}><I.right size={15}/></button></div>
        <h3 className="h3">{item.title}</h3><span className="muted">{STATUS_LABEL[item.status]} · {item.episode} серий · {item.score?'оценка '+item.score:'Без оценки'} · {item.source==='shikimori'?'Shikimori':'MAL'} ID {item.externalId}</span>
        {outcomes[index]?<div className="chip green">{outcomes[index]==='imported'?'Добавлено':'Уже есть, оставлено без изменений'}</div>:<>
          {known?<div className="row" style={{gap:12,padding:12,borderRadius:12,background:'#ffffff08'}}><Poster src={known.poster} alt="" style={{width:44,borderRadius:6}}/><div className="grow"><strong>{known.title}</strong><div className="muted">Совпадение MAL ID в архиве Nya Anime</div></div><button className="btn ghost sm" disabled={busy} onClick={()=>apply(known)}>Сверить ID и добавить</button></div>:null}
          <form className="row" style={{gap:8}} onSubmit={e=>{e.preventDefault();void search();}}><input className="field grow" aria-label="Поиск совпадения" value={query} disabled={busy} onChange={e=>setQuery(e.target.value)}/><button className="btn primary sm" disabled={busy||query.trim().length<2}>Найти в каталоге</button></form>
          {searched&&!candidates.length&&!busy?<p className="muted">Совпадений нет</p>:null}
          {candidates.map(a=><div key={a.id} className="row" style={{gap:12,padding:8,borderRadius:12,background:'#ffffff06'}}><Poster src={a.poster} alt="" style={{width:44,borderRadius:6}}/><div className="grow"><Link to={'/anime/'+a.url} target="_blank" className="link">{a.title}</Link><p className="muted">{[a.year,a.kind,a.episodes?.count? a.episodes.count+' серий':null].filter(Boolean).join(' · ')}</p></div><button className="btn ghost sm" disabled={busy} onClick={()=>apply(a)}>Сверить ID и добавить</button></div>)}
        </>}
        <span className="muted" style={{fontSize:13}}>Исторические даты просмотренных серий не импортируются: Nya Wrapped не будет считать их просмотренными сегодня. Уведомления для перенесённых тайтлов выключены.</span>
      </>}
    </section>:null}
  </div>
}

// ---------- Новая страница: импорт по нику, из файла, экспорт и очистка ----------
type Tab = 'remote' | 'file' | 'data';
/** Загруженный профиль Yummy Anime: ник для переноса активности и её сводка. */
export interface YummyLoaded { nick: string; nickname: string; activity: YummyActivitySummary }
type Source = 'yummy' | 'shikimori' | 'mal' | 'anilist';
type Phase = { done: number; total: number; matched: number; imported: number; updated: number; skipped: number; missed: RemoteItem[] };

export default function ImportPage() {
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'remote';
  const [bulk, setBulk] = useState<RemoteItem[] | null>(null);
  const [yummy, setYummy] = useState<YummyLoaded | undefined>();
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 960, paddingBottom: 64 }}>
      <PageHead title="Импорт и экспорт" side={<Link className="btn ghost sm" to="/settings#s-data"><I.gear size={14} />Настройки</Link>} />
      <div className="seg" role="tablist" aria-label="Разделы" style={{ alignSelf: 'flex-start' }}>
        {([['remote', 'С сайта по нику'], ['file', 'Из файла'], ['data', 'Экспорт и очистка']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setBulk(null); setSp(k === 'remote' ? {} : { tab: k }, { replace: true }); }}>{l}</button>
        ))}
      </div>
      {bulk ? <BulkImport items={bulk} yummy={yummy} onBack={() => setBulk(null)} /> : tab === 'remote' ? <RemoteImport onLoaded={(items, y) => { setYummy(y); setBulk(items); }} /> : tab === 'file' ? <FileImport onBulk={setBulk} /> : <DataTools />}
    </main>
  );
}

/** Импорт целиком (по нику с любого сайта или из файла) — для страницы импорта и настроек. */
export function ImportHub() {
  const [tab, setTab] = useState<'remote' | 'file'>('remote');
  const [bulk, setBulk] = useState<RemoteItem[] | null>(null);
  const [yummy, setYummy] = useState<YummyLoaded | undefined>();
  if (bulk) return <div className="imp-hub"><BulkImport items={bulk} yummy={yummy} onBack={() => setBulk(null)} /></div>;
  return (
    <div className="imp-hub col" style={{ gap: 14 }}>
      <div className="seg" role="tablist" aria-label="Откуда импортировать" style={{ alignSelf: 'flex-start' }}>
        {([['remote', 'С сайта по нику'], ['file', 'Из файла']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'remote' ? <RemoteImport onLoaded={(items, y) => { setYummy(y); setBulk(items); }} /> : <FileImport onBulk={(items) => { setYummy(undefined); setBulk(items); }} />}
    </div>
  );
}

/** Перенесённая из Yummy активность: сводка и удаление. Ничего не показывает, если переноса не было. */
export function YummyActivityCard() {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const yummy = useLoad(() => api.get<{ activity: YummyActivitySummary }>('/api/import/yummy-activity'), []);
  const drop = async () => {
    if (!(await confirm({ title: 'Убрать активность из Yummy?', text: 'Перенесённые дни исчезнут из календаря профиля. Списки не изменятся.', ok: 'Убрать', danger: true }))) return;
    setBusy(true);
    try { await api.del('/api/import/yummy-activity'); yummy.reload(); toast({ text: 'Активность из Yummy убрана', kind: 'success' }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const a = yummy.data?.activity;
  if (!a?.days) return null;
  return (
    <section className="set-card">
      <div className="set-head"><span className="set-ico"><I.flame size={17} /></span><div className="col grow" style={{ gap: 2 }}><h2 className="h3" style={{ fontSize: 17 }}>Активность из Yummy Anime</h2><span className="faint" style={{ fontSize: 13 }}>{a.days} дн. · {fmtMin(a.minutes)} · серий: {a.episodes} — видно в календаре профиля</span></div>
        <button className="btn ghost sm" aria-busy={busy} onClick={drop}>Убрать</button></div>
    </section>
  );
}

export function RemoteImport({ onLoaded }: { onLoaded: (items: RemoteItem[], yummy?: YummyLoaded) => void }) {
  const [source, setSource] = useState<Source>('yummy');
  const [nick, setNick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api.get<{ items: RemoteItem[]; yummy?: { nickname: string; activity: YummyActivitySummary } }>('/api/import/remote' + qs({ source, user: nick.trim() }));
      onLoaded(r.items, r.yummy ? { nick: nick.trim(), ...r.yummy } : undefined);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="set-card imp-remote">
      <div className="set-head">
        <span className="set-ico"><I.upload size={18} /></span>
        <div className="col grow" style={{ gap: 2 }}><h2 className="h3" style={{ fontSize: 17 }}>Перенести список с другого сайта</h2><span className="faint" style={{ fontSize: 13 }}>Нужен открытый список. Пароль не нужен — только ник.</span></div>
      </div>
      <RadioCards<Source> label="Сайт" value={source} onChange={setSource} options={[
        { value: 'yummy', title: 'Yummy Anime', sub: 'ник или ссылка на профиль — списки и активность' },
        { value: 'shikimori', title: 'Shikimori', sub: 'shikimori.one — ник из адреса профиля' },
        { value: 'mal', title: 'MyAnimeList', sub: 'myanimelist.net — имя пользователя' },
        { value: 'anilist', title: 'AniList', sub: 'anilist.co — имя пользователя' },
      ]} />
      <form className="row" style={{ gap: 8, flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); void load(); }}>
        <span className="field-prefix grow" style={{ minWidth: 220 }}><span aria-hidden="true">@</span><input className="field" value={nick} onChange={(e) => setNick(e.target.value)} placeholder={source === 'yummy' ? 'ник или ссылка на профиль' : source === 'shikimori' ? 'ник на Shikimori' : 'username'} aria-label="Ник" maxLength={source === 'yummy' ? 160 : 40} required /></span>
        <button className="btn primary" disabled={nick.trim().length < 2} aria-busy={busy}>Загрузить список</button>
      </form>
      {error ? <div className="notice-err"><I.alert size={16} />{error}</div> : null}
      {source === 'yummy' ? <span className="field-hint">Переносятся списки, избранное, оценки и активность за последние полгода. На какой серии ты сейчас, Yummy без входа не показывает — у «Смотрю» серию отметишь сам. Пароль не нужен.</span> : <span className="field-hint">Записи сопоставляются с каталогом по MAL ID. Твои текущие записи не меняются, если не выбрать «Обновлять существующие». История просмотров не придумывается — переносятся только списки, серии и оценки.</span>}
    </section>
  );
}

/** Массовый импорт: сопоставление пачками по 12 и добавление пачками по 25, с прогрессом. */
export function BulkImport({ items, yummy, onBack }: { items: RemoteItem[]; yummy?: YummyLoaded; onBack: () => void }) {
  const toast = useToast();
  const [statuses, setStatuses] = useState<Status[]>(['watching', 'planned', 'completed', 'paused', 'dropped']);
  const [overwrite, setOverwrite] = useState(false);
  const [withActivity, setWithActivity] = useState(!!yummy?.activity.days);
  const [activityDone, setActivityDone] = useState<YummyActivitySummary | null>(null);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);
  const counts = STATUS_ORDER.map((s) => [s, items.filter((i) => i.status === s).length] as const);
  const chosen = items.filter((i) => statuses.includes(i.status));
  const run = async () => {
    setRunning(true);
    stop.current = false;
    const p: Phase = { done: 0, total: chosen.length, matched: 0, imported: 0, updated: 0, skipped: 0, missed: [] };
    setPhase({ ...p });
    try {
      if (yummy && withActivity) {
        const r = await api.post<{ activity: YummyActivitySummary }>('/api/import/yummy-activity', { user: yummy.nick });
        setActivityDone(r.activity);
      }
      for (let i = 0; i < chosen.length && !stop.current; i += 12) {
        const part = chosen.slice(i, i + 12);
        // Yummy: id тайтла уже из каталога — сопоставлять не нужно
        const direct = part.filter((x) => x.animeId), rest = part.filter((x) => !x.animeId);
        const m: { items: { externalId: number; anime: { id: number } | null }[] } = !rest.length ? { items: [] } : await api.post<{ items: { externalId: number; anime: { id: number } | null }[] }>('/api/import/match', { items: rest.map((x) => ({ externalId: x.externalId, title: x.title, titleRu: x.titleRu })) });
        const found = [...direct.map((x) => ({ animeId: x.animeId!, status: x.status, episode: x.episode, score: x.score, favorite: x.favorite })), ...rest.flatMap((x) => { const hit = m.items.find((y) => y.externalId === x.externalId)?.anime; if (!hit) { p.missed.push(x); return []; } return [{ animeId: hit.id, status: x.status, episode: x.episode, score: x.score, favorite: false }]; })];
        p.matched += found.length;
        if (found.length) {
          const r = await api.post<{ results: { animeId: number; state: string }[] }>('/api/import/apply', { mode: overwrite ? 'overwrite' : 'skip', entries: found });
          for (const x of r.results) { if (x.state === 'imported') p.imported++; else if (x.state === 'updated') p.updated++; else { const lost = x.state === 'error' ? direct.find((y) => y.animeId === x.animeId) : undefined; if (lost) p.missed.push(lost); else p.skipped++; } }
        }
        p.done = Math.min(chosen.length, i + 12);
        setPhase({ ...p, missed: [...p.missed] });
      }
      toast({ text: chosen.length ? `Готово: добавлено ${p.imported}, обновлено ${p.updated}` : 'Активность перенесена', kind: 'success' });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setRunning(false); }
  };
  const pct = phase ? Math.round((phase.done / Math.max(1, phase.total)) * 100) : 0;
  return (
    <section className="set-card imp-bulk">
      <div className="set-head">
        <span className="set-ico"><I.list size={16} /></span>
        <div className="col grow" style={{ gap: 2 }}><h2 className="h3" style={{ fontSize: 17 }}>Найдено записей: {items.length}</h2><span className="faint" style={{ fontSize: 13 }}>Выбери, что перенести</span></div>
        {!running ? <button className="btn ghost sm" onClick={onBack}><I.left size={13} />Назад</button> : null}
      </div>
      {!phase ? (
        <>
          <div className="set-checks">
            {counts.map(([s, n]) => <Checkbox key={s} label={`${STATUS_LABEL[s]} · ${n}`} checked={statuses.includes(s)} disabled={!n} onChange={(v) => setStatuses(v ? [...statuses, s] : statuses.filter((x) => x !== s))} />)}
          </div>
          {yummy?.activity.days ? <Toggle on={withActivity} onChange={setWithActivity} label="Перенести активность за полгода" sub={`${yummy.activity.days} дн. · ${fmtMin(yummy.activity.minutes)} · серий: ${yummy.activity.episodes}. Появится в календаре профиля с пометкой «из Yummy Anime»; на достижения не влияет.`} /> : null}
          <Toggle on={overwrite} onChange={setOverwrite} label="Обновлять то, что уже есть в трекере" sub="Статус, серии и оценка возьмутся из импорта. Изменения попадут в журнал — их видно и можно отследить." />
          <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={!chosen.length && !(yummy && withActivity)} onClick={run}><I.upload size={15} />{chosen.length ? `Импортировать ${chosen.length}` : 'Перенести активность'}</button>
        </>
      ) : (
        <div className="col" style={{ gap: 12 }}>
          <div className="imp-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
          {activityDone ? <span className="chip green" style={{ alignSelf: 'flex-start' }}>Активность перенесена: {activityDone.days} дн., {fmtMin(activityDone.minutes)}</span> : null}
          <div className="imp-stats">
            <span><b>{phase.done}</b> из {phase.total} обработано</span>
            <span className="ok"><b>{phase.imported}</b> добавлено</span>
            <span><b>{phase.updated}</b> обновлено</span>
            <span><b>{phase.skipped}</b> уже было</span>
            <span className="miss"><b>{phase.missed.length}</b> не найдено</span>
          </div>
          {running ? <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => { stop.current = true; }}>Остановить</button> : <Link className="btn primary sm" style={{ alignSelf: 'flex-start' }} to="/tracker">Открыть трекер</Link>}
          {!running && phase.missed.length ? (
            <details className="imp-missed">
              <summary>Не нашлись в каталоге ({phase.missed.length}) — их можно найти поиском в шапке и добавить вручную</summary>
              <ul>{phase.missed.map((m) => <li key={m.externalId}>{m.titleRu || m.title} <span className="faint">· {STATUS_LABEL[m.status]}{m.animeId ? '' : ' · MAL ' + m.externalId}</span></li>)}</ul>
            </details>
          ) : null}
        </div>
      )}
    </section>
  );
}

/** Экспорт в разные форматы, очистка списков и истории. */
function DataTools() {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState('');
  const [clearWhat, setClearWhat] = useState<Status | 'all'>('dropped');
  const [typed, setTyped] = useState('');
  const download = (href: string) => { const a = document.createElement('a'); a.href = href; a.download = ''; document.body.append(a); a.click(); a.remove(); };
  const malExport = async () => {
    setBusy('mal');
    try {
      // Сначала дозаполняем MAL ID у старых записей
      for (let i = 0; i < 50; i++) { const r = await api.post<{ left: number }>('/api/me/backfill-ids'); if (!r.left) break; }
      download('/api/me/export/list?format=mal');
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(''); }
  };
  const clear = async () => {
    const label = clearWhat === 'all' ? 'все списки' : `список «${STATUS_LABEL[clearWhat]}»`;
    if (!(await confirm({ title: `Очистить ${label}?`, text: 'Записи можно вернуть по одной из журнала изменений.', ok: 'Очистить', danger: true }))) return;
    setBusy('clear');
    try { const r = await api.del<{ removed: number }>('/api/entries' + qs({ status: clearWhat, confirm: 'УДАЛИТЬ' })); toast({ text: `Удалено записей: ${r.removed}`, kind: 'success' }); setTyped(''); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(''); }
  };
  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="set-card">
        <div className="set-head"><span className="set-ico"><I.upload size={17} style={{ transform: 'rotate(180deg)' }} /></span><div className="col grow" style={{ gap: 2 }}><h2 className="h3" style={{ fontSize: 17 }}>Выгрузить списки</h2><span className="faint" style={{ fontSize: 13 }}>Файл скачается на устройство</span></div></div>
        <div className="exp-grid">
          <button className="exp-card" onClick={malExport} aria-busy={busy === 'mal'}><b>MyAnimeList XML</b><span>Подходит для импорта на MAL и Shikimori</span></button>
          <button className="exp-card" onClick={() => download('/api/me/export/list?format=csv')}><b>Таблица CSV</b><span>Открывается в Excel и Google Таблицах</span></button>
          <button className="exp-card" onClick={() => download('/api/me/export')}><b>Резервная копия Nya</b><span>Всё: трекер, история, топы, коллекции</span></button>
        </div>
      </section>
      <YummyActivityCard />
      <section className="set-card danger-zone">
        <div className="set-head"><span className="set-ico"><I.trash size={17} /></span><div className="col grow" style={{ gap: 2 }}><h2 className="h3" style={{ fontSize: 17 }}>Очистить списки</h2><span className="faint" style={{ fontSize: 13 }}>Каждая удалённая запись остаётся в журнале — её можно вернуть</span></div></div>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <Select<Status | 'all'> label="Что очистить" value={clearWhat} onChange={setClearWhat} options={[...STATUS_ORDER.map((s) => ({ value: s as Status | 'all', label: STATUS_LABEL[s] })), { value: 'all', label: 'Все списки целиком' }]} style={{ minWidth: 220 }} />
          <input className="field" style={{ width: 200 }} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Впиши: УДАЛИТЬ" aria-label="Подтверждение: впиши слово УДАЛИТЬ" />
          <button className="btn danger" disabled={typed.trim().toUpperCase() !== 'УДАЛИТЬ'} aria-busy={busy === 'clear'} onClick={clear}>Очистить</button>
        </div>
        <span className="field-hint">История просмотров удаляется отдельно — на странице <Link className="link" to="/history">Истории</Link>. Журнал изменений — на вкладке «Журнал» там же.</span>
      </section>
    </div>
  );
}
