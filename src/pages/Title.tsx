import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { EpisodeRatings } from '../components/EpisodeRatings';
import { noteNightEpisode, skippedText } from '../lib/afterPlus';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { tvModeFromSearch } from '../lib/tvPlayerRemote';
import { CompactTitle } from '../components/CompactTitle';
import { TitleReviews } from '../components/TitleReviews';
import type { AnimeFull, Entry, Guide, Status } from '../../shared/types';
import { STATUS_LABEL, STATUS_ORDER } from '../../shared/types';
import { EpTrack } from '../components/EpTrack';
import { ArcBar } from '../components/ArcBar';
import { Ambient, ErrorBox, I, Modal, Poster, Skeleton, Switch, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fullPoster } from '../lib/entry';
import { CollectionPicker } from '../components/CollectionPicker';
import { fillersAhead, rangeText } from '../lib/platform';
import type { SkipFillersResult } from '../../shared/platform';
import { countdown, eps, fmtDate, hhmm, plural } from '../lib/format';
import { Fold, PCard, SecHead, Rating, SectionNav } from '../components/layout';
import { WatchTogetherButton } from '../components/WatchTogether';
import { RecommendButton } from '../components/FriendRecs';
import { ShareButton } from '../components/ShareCard';
import { Comments } from '../components/Comments';
import { FunTitle } from '../components/FunTitle';
import { usePrefs } from '../lib/prefs';
import { isExtra } from '../lib/filters';
import { episodeRange, guideTimeline } from '../lib/guideTimeline';
import { readStrictSpoilers,readGuideSpoilers,saveGuideSpoilers,hideArcName,showArcNote } from '../lib/spoilerSettings';
import { guideState, isBusy, partialText, retryText } from '../lib/guideStatus';

const InlineWatch=lazy(()=>import('./WatchPreview').then(m=>({default:m.Preview})));

type Resp = { anime: AnimeFull; entry: Entry | null; favOnly?: boolean };

export default function Title() {
  const { id } = useParams();
  const { user } = useAuth();
  const prefs = usePrefs();
  const toast = useToast();
  const r = useLoad(() => api.get<Resp>('/api/anime/' + encodeURIComponent(id!)), [id]);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [favOnly, setFavOnly] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [dropOpen, setDropOpen] = useState(false);
  useEffect(() => { setEntry(r.data?.entry ?? null); setFavOnly(!!r.data?.favOnly); }, [r.data]);
  // Отметил серию в подсказке «Досмотрел?» или в другой вкладке
  const animeId = r.data?.anime.id;
  const localWatch=import.meta.env.DEV&&user?.role==='admin';
  const publicAccess=useLoad(()=>animeId&&!localWatch?api.get<{animeId:number;available:boolean}>('/api/playback/public-availability/'+animeId):Promise.resolve({animeId:animeId??0,available:false}),[animeId,localWatch]);
  const showWatch=localWatch||!!(publicAccess.data?.animeId===animeId&&publicAccess.data?.available);
  // Пришли с телевизора (?tv=1), а плеера для тайтла нет — на обычной странице пульт бессилен, возвращаем на ТВ-страницу тайтла
  const loc = useLocation(), navigate = useNavigate();
  const tvNoPlayer = tvModeFromSearch(loc.search) && !localWatch && !!r.data && (publicAccess.data?.animeId === animeId && !publicAccess.data?.available || !!publicAccess.error);
  useEffect(() => { if (tvNoPlayer && r.data) navigate('/tv/anime/' + r.data.anime.url, { replace: true }); }, [tvNoPlayer]);
  const reload = useRef(r.reload);
  reload.current = r.reload;
  useEffect(() => {
    const onEntry = (ev: Event) => { const e = (ev as CustomEvent<Entry>).detail; if (e.animeId === animeId) setEntry(e); };
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 30_000) reload.current();
    };
    window.addEventListener('nya:entry', onEntry);
    document.addEventListener('visibilitychange', onVis);
    return () => { window.removeEventListener('nya:entry', onEntry); document.removeEventListener('visibilitychange', onVis); };
  }, [animeId]);
  // Переход по ссылке вида /anime/x#comments: страница грузится асинхронно, прокручиваем сами
  const ready = !!r.data;
  useEffect(() => {
    if (!ready || !location.hash) return;
    const t = setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 600);
    return () => clearTimeout(t);
  }, [ready, id, location.hash === '#t-watch' && showWatch]);
  useEffect(() => {
    if (r.data) document.title = r.data.anime.title + ' — Nya Anime';
    return () => { document.title = 'Nya Anime'; };
  }, [r.data]);

  if (r.error) return <main className="wrap" style={{ paddingTop: 24 }}><ErrorBox text={r.error} retry={r.reload} /></main>;
  if (!r.data || (r.loading && r.data.anime.url !== id && String(r.data.anime.id) !== id)) return (
    <main className="wrap row" style={{ gap: 40, alignItems: 'flex-start', paddingTop: 36 }}>
      <Skeleton w={270} h={405} r={18} />
      <div className="grow col" style={{ gap: 18 }}><Skeleton h={30} w="40%" /><Skeleton h={60} w="70%" /><Skeleton h={40} w="50%" /><Skeleton h={54} w="60%" /></div>
    </main>
  );
  const a = r.data.anime;
  const total = a.episodes?.count || a.episodes?.aired || 0;
  const single = a.kindAlias === 'movie' || total === 1;

  const fav = !!entry?.favorite || favOnly;
  // Избранное не требует статуса в списке
  const toggleFav = async () => {
    if (!user) return save({});
    try {
      const res = await api.put<{ entry: Entry | null; favorite: boolean }>('/api/favorites/' + a.id, { on: !fav });
      if (res.entry) setEntry(res.entry);
      setFavOnly(!res.entry && res.favorite);
      toast(res.favorite ? 'Добавлено в избранное' : 'Убрано из избранного');
    } catch (e: any) { toast(e.message); }
  };

  const save = async (patch: Partial<{ status: Status; episode: number; score: number | null; dropReason: string | null; notify: boolean; favorite: boolean }>, msg?: string) => {
    if (!user) return toast({ text: 'Войди, чтобы вести трекер', action: { label: 'Войти', run: () => (location.href = '/login?next=' + encodeURIComponent(location.pathname)) } });
    try {
      const res = await api.put<{ entry: Entry }>('/api/entries/' + a.id, patch);
      setEntry(res.entry);
      if (msg) toast(msg);
    } catch (e: any) {
      toast(e.message);
    }
  };
  const plus = async () => {
    if (!user) return save({});
    try {
      const res = await api.post<{ entry: Entry; skippedFillers?: number[] }>(`/api/entries/${a.id}/plus`);
      setEntry(res.entry);
      const night = noteNightEpisode();
      toast(res.entry.status === 'completed' ? 'Досмотрено целиком. Поставишь оценку?' : [`${res.entry.episode}-я серия отмечена`, skippedText(res.skippedFillers)].filter(Boolean).join('. '));
      if (night) toast({ text: night, kind: 'info' });
      if (res.entry.status === 'completed' && !res.entry.score) setScoreOpen(true);
    } catch (e: any) {
      toast(e.message);
    }
  };
  const remove = async () => {
    const prev = entry;
    await api.del('/api/entries/' + a.id).catch(() => {});
    setEntry(null);
    if (prev?.favorite) setFavOnly(true);
    toast({ text: 'Убрано из трекера', action: prev ? { label: 'Вернуть', run: () => save({ status: prev.status, episode: prev.episode, score: prev.score }) } : undefined });
  };

  const ep = entry?.episode ?? 0;
  // Явный пропуск известных филлеров: сервер засчитывает их как просмотренные и двигает трекер
  const skipFillers = async (episodes: number[]) => {
    try {
      const res = await api.post<SkipFillersResult>(`/api/entries/${a.id}/skip-fillers`, { episodes });
      toast(res.skipped.length ? `Пропущено и засчитано: ${rangeText(res.skipped)}` : 'Эти серии уже засчитаны');
      r.reload();
    } catch (e: any) { toast(e.message); }
  };

  const next = a.episodes?.next && a.episodes.next * 1000 > Date.now() ? a.episodes.next : null;
  const meta = [a.kind, a.year, total ? (a.statusAlias === 'ongoing' && a.episodes?.aired ? `${a.episodes.aired} из ${a.episodes.count || '?'} серий` : eps(total)) : null, a.status, a.minAge].filter(Boolean);
  const nav = [
    { id: 't-top', label: 'О тайтле', icon: <I.info size={15} /> },
    ...(showWatch?[{id:'t-watch',label:'Смотреть', icon: <I.play size={15} />}]:[]),
    ...(user ? [{ id: 't-fun', label: 'Для себя и друзей', icon: <I.sparkle size={15} /> }] : []),
    ...(!single ? [{ id: 't-guide', label: 'Серии', icon: <I.list size={15} /> }] : []),
    ...(a.viewingOrder.length > 1 ? [{ id: 't-order', label: 'Порядок просмотра', count: a.viewingOrder.length, icon: <I.layers size={15} /> }] : []),
    { id: 't-reviews', label: 'Рецензии', icon: <I.star size={15} /> },
    { id: 't-similar', label: 'Похожие', icon: <I.grid size={15} /> },
    ...(!prefs.hideComments ? [{ id: 't-comments', label: 'Обсуждение', icon: <I.chat size={15} /> }] : []),
  ];

  return (
    <div className="page">
      <Ambient src={a.posterFull || fullPoster(a.poster)} />
      <main className="wrap col" style={{ gap: 28, paddingTop: 28, paddingBottom: 64 }}>
        <section className="t-hero anchor" id="t-top">
          <Poster src={a.posterFull || a.poster} alt={'Постер «' + a.title + '»'} className="t-poster" />
          <div className="col" style={{ gap: 14, minWidth: 0 }}>
            <div className="col t-headblock" style={{ gap: 6 }}>
              <CompactTitle title={a.title}/>
              {a.otherTitles[0] && a.otherTitles[0] !== a.title ? <div className="muted" style={{ fontSize: 14 }}>{a.otherTitles[0]}</div> : null}
            </div>
            <div className="t-meta">{meta.map((m, i) => <span key={i}>{m}</span>)}</div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {([['MAL', a.ratings.mal], ['Shikimori', a.ratings.shikimori]] as const).filter(([, v]) => v).map(([k, v]) => (
                <span key={k} className="t-score x-rating"><I.star size={14} />{Number(v).toFixed(1)}<small>{k}</small></span>
              ))}
              {a.genres.slice(0, 5).map((g) => <Link key={g} className="chip chip-link" to={'/catalog?genre=' + encodeURIComponent(g)} title={'Каталог: ' + g}>{g}</Link>)}
            </div>
            <div className="t-actions">
              {showWatch?<button className="btn primary" onClick={()=>{document.getElementById("t-watch")?.scrollIntoView({behavior:"smooth",block:"start"});}}><I.play size={14} />Смотреть</button>:null}
              <StatusMenu entry={entry} onPick={(s) => (s === 'dropped' ? (user ? setDropOpen(true) : save({})) : save({ status: s }, `Статус: ${STATUS_LABEL[s].toLowerCase()}`))} onRemove={entry ? remove : undefined} />
              {entry && !single ? <EpisodeInput value={ep} max={total} onSave={(n) => save({ episode: n }, `Отмечено: ${n} из ${total || '?'}`)} onPlus={plus} /> : null}
              <button className={'btn ghost t-score-btn' + (entry?.score ? ' on' : '')} onClick={() => (user ? setScoreOpen(true) : save({}))}>
                {entry?.score ? <I.star size={20} /> : <I.starLine size={20} />}{entry?.score ? <b>{entry.score}</b> : 'Оценить'}
              </button>
              <button className={'icon-btn fav-btn' + (fav ? ' on' : '')} aria-pressed={fav} title={fav ? 'Убрать из избранного' : 'В избранное'} aria-label={fav ? 'Убрать из избранного' : 'Добавить в избранное'} onClick={toggleFav}>
                {fav ? <I.heartFill size={22} /> : <I.heart size={22} />}
              </button>
              {user ? <CollectionPicker animeId={a.id} title={a.title} /> : null}
              {entry?.status === 'completed' ? <ShareButton kind="done" title={a.title} poster={a.poster} score={entry.score} episodes={total || null} label="Поделиться" /> : null}
              {user ? <RecommendButton animeId={a.id} title={a.title} /> : null}
              {showWatch ? <WatchTogetherButton animeId={a.id} episode={Math.max(1, Math.min(entry && !single ? ep + 1 : 1, total || 9999))} /> : null}
              {entry ? (
                <button className="icon-btn t-bell" aria-label={entry.notify ? 'Не присылать уведомления о сериях' : 'Присылать уведомления о сериях'} title={entry.notify ? 'Уведомления о сериях включены' : 'Уведомления о сериях выключены'} onClick={() => save({ notify: !entry.notify }, entry.notify ? 'Уведомления о сериях выключены' : 'Уведомления о сериях включены')} style={{ color: entry.notify ? 'var(--accent-soft)' : undefined }}>
                  <I.bell />
                </button>
              ) : null}
            </div>
            {entry && !single && total ? <div className="t-track"><EpTrack episode={ep} aired={a.episodes?.aired || total} total={total} done={entry.status === 'completed'} /></div> : null}
            {next ? <div className="t-next"><I.clock size={15} /><span>{(a.episodes!.aired || 0) + 1}-я серия через <b>{countdown(next - Math.floor(Date.now() / 1000))}</b> <span className="nowrap">({fmtDate(next)}, {hhmm(next)})</span></span></div> : null}
            {entry?.status === 'dropped' && entry.dropReason ? <div className="muted" style={{ fontSize: 13 }}>Почему бросил: {entry.dropReason}</div> : null}
            <SpoilerGate enabled={readStrictSpoilers()} label="Описание"><About a={a} /></SpoilerGate>
          </div>
        </section>

        {showWatch?<section id="t-watch" className="anchor"><Suspense fallback={<Skeleton h={360} r={16}/>}><InlineWatch key={a.id+':'+(user?.id??'guest')+':'+localWatch} publicMode={!localWatch} accountAllowed={!!user} data={{anime:a,entry}} requested={null} embedded onSynced={()=>reload.current()}/></Suspense></section>:null}

        <div className="title-details">
          <div className="t-blocks">
            <FunTitle key={'f' + a.id} a={a} entry={entry} />
            <TitleDetails key={a.id} a={a} episode={ep} single={single} skipFillers={entry ? skipFillers : undefined} />
            {!single && total > 1 ? <Fold id="t-eprate" store="t-eprate" title="Оценки серий" icon={<I.chart size={17} />} hint="какие серии зрителям понравились"><EpisodeRatings key={'e' + a.id} animeId={a.id} episodes={a.episodes?.aired || total} progress={entry ? (entry.status === 'completed' ? Math.max(ep, total) : ep) : null} /></Fold> : null}
            <Fold id="t-reviews" store="t-reviews" title="Рецензии" icon={<I.star size={17} />} hint="мнения зрителей"><TitleReviews key={'r' + a.id} anime={{ id: a.id, title: a.title, poster: a.poster }} /></Fold>
            <section id="t-similar" className="anchor"><Similar key={'s' + a.id} id={a.id} /></section>
            {!prefs.hideComments ? <section id="t-comments" className="anchor"><Comments key={'c' + a.id} animeId={a.id} animeUrl={a.url} episodes={single ? 0 : a.episodes?.aired || a.episodes?.count || 0} progress={entry ? ep : null} durationSec={(a.durationMin || 0) * 60} single={single} /></section> : null}
          </div>
          <aside className="t-aside">
            <SectionNav items={nav} variant="rail" />
            <section className="col t-info">
              <h2 className="h3">Информация</h2>
              <Facts a={a} />
            </section>
            {a.otherTitles.length > 1 ? <div className="faint" style={{ fontSize: 13, padding: '0 6px', lineHeight: 1.5 }}>Другие названия: {a.otherTitles.slice(0, 4).join('; ')}</div> : null}
          </aside>
        </div>
      </main>
      {scoreOpen ? <ScoreModal value={entry?.score ?? null} onClose={() => setScoreOpen(false)} onPick={(s) => { setScoreOpen(false); save({ score: s, ...(entry ? {} : { status: 'completed' as Status }) }, s ? `Оценка ${s} сохранена` : 'Оценка убрана'); }} /> : null}
      {dropOpen ? <DropModal value={entry?.dropReason ?? ''} onClose={() => setDropOpen(false)} onSave={(reason) => { setDropOpen(false); save({ status: 'dropped', dropReason: reason || null }, 'Отмечено как брошенное'); }} /> : null}
    </div>
  );
}

function StatusMenu({ entry, onPick, onRemove }: { entry: Entry | null; onPick: (s: Status) => void; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} className="t-status" style={{ position: 'relative' }}>
      <button className={'btn ' + (entry ? 'status-on' : 'ghost')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {entry ? <><I.check size={15} />{STATUS_LABEL[entry.status]}</> : <><I.plus size={15} />В список</>}
        <I.chevron size={14} style={{ opacity: 0.7 }} />
      </button>
      {open ? (
        <div className="pop-menu" role="menu" style={{ top: 46 }}>
          {STATUS_ORDER.map((s) => (
            <button key={s} role="menuitemradio" aria-checked={entry?.status === s} onClick={() => { setOpen(false); onPick(s); }} style={entry?.status === s ? { color: 'var(--accent-pale)', fontWeight: 700 } : undefined}>{STATUS_LABEL[s]}</button>
          ))}
          {onRemove ? <button role="menuitem" onClick={() => { setOpen(false); onRemove(); }} style={{ color: 'var(--muted)', borderTop: '1px solid var(--border)', borderRadius: 0, marginTop: 4 }}>Убрать из списка</button> : null}
        </div>
      ) : null}
    </div>
  );
}

function EpisodeInput({ value, max, onSave, onPlus }: { value: number; max: number; onSave: (n: number) => void; onPlus: () => void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const n = Math.max(0, Math.min(max || 9999, parseInt(v, 10) || 0));
    if (n !== value) onSave(n);
    else setV(String(value));
  };
  return (
    <label className="row t-ep" style={{ gap: 8, padding: '0 7px 0 14px', borderRadius: 999, background: 'var(--pill)', fontSize: 13, fontWeight: 600 }}>
      Серия
      <input className="field" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="Сколько серий просмотрено" style={{ width: 56, height: 32, padding: '0 10px', textAlign: 'center', borderRadius: 999 }} />
      <span className="muted">из {max || '?'}</span>
      <button type="button" className="ep-plus" aria-label="Отметить следующую серию" title="+1 серия" disabled={!!max && value >= max} onClick={onPlus}><I.plus size={14} /></button>
    </label>
  );
}

function ScoreModal({ value, onClose, onPick }: { value: number | null; onClose: () => void; onPick: (s: number | null) => void }) {
  return (
    <Modal onClose={onClose} label="Моя оценка">
      <h2 className="h3">Моя оценка</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} className="pill-toggle" aria-pressed={value === n} onClick={() => onPick(n)} style={{ height: 48, fontSize: 18 }}>{n}</button>
        ))}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>Оценки 8 и выше топы считают «понравилось» и ищут похожее.</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {value ? <button className="btn ghost sm" onClick={() => onPick(null)}>Убрать оценку</button> : null}
        <button className="btn ghost sm" onClick={onClose}>Закрыть</button>
      </div>
    </Modal>
  );
}

function DropModal({ value, onClose, onSave }: { value: string; onClose: () => void; onSave: (r: string) => void }) {
  const [v, setV] = useState(value);
  const QUICK = ['Скучно', 'Затянуто', 'Не мой жанр', 'Слабая рисовка', 'Слишком мрачно'];
  return (
    <Modal onClose={onClose} label="Почему бросил">
      <h2 className="h3">Почему бросил?</h2>
      <p className="muted" style={{ margin: 0, fontSize: 15 }}>Необязательно. Причина помогает топам не советовать похожее.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        {QUICK.map((q) => <button key={q} className="pill-toggle" aria-pressed={v === q} onClick={() => setV(q)}>{q}</button>)}
      </div>
      <input className="field" value={v} onChange={(e) => setV(e.target.value)} placeholder="Или своими словами" maxLength={300} autoFocus />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn ghost sm" onClick={onClose}>Отмена</button>
        <button className="btn primary sm" onClick={() => onSave(v.trim())}>Бросить</button>
      </div>
    </Modal>
  );
}

type GuideLoad = ReturnType<typeof useLoad<{ guide: Guide } | null>>;

function TitleDetails({ a, episode, single, skipFillers }: { a: AnimeFull; episode: number; single: boolean; skipFillers?: (eps: number[]) => Promise<void> }) {
  const { user } = useAuth();
  const toast = useToast();
  const [n, setN] = useState(0);
  const strict=readStrictSpoilers();
  const enabled = !single || a.viewingOrder.length > 1;
  const g: GuideLoad = useLoad(() => enabled ? api.get<{ guide: Guide }>(`/api/anime/${a.id}/guide${n ? '?rebuild=1' : ''}`) : Promise.resolve(null), [a.id, n, enabled]);
  const rebuild = () => { if (g.loading) return; setN(x => x + 1); toast('Собираю гайд заново'); };
  return (
    <>
      {!single ? <Fold id="t-guide" store="t-guide" title="Серии" icon={<I.list size={17} />} hint="гайд, филлеры и что пропустить"><GuideCard anime={a} episode={episode} g={g} rebuild={rebuild} skipFillers={skipFillers} /></Fold> : null}
      {a.viewingOrder.length > 1 ? <Fold id="t-order" store="t-order" title="Порядок просмотра" icon={<I.layers size={17} />} hint={a.viewingOrder.length + ' ' + plural(a.viewingOrder.length, 'часть', 'части', 'частей')}><SpoilerGate enabled={strict} label="Порядок просмотра"><Order a={a} guide={g.data?.guide?.animeId === a.id ? g.data.guide : undefined} loading={g.loading} rebuild={user?.role === 'admin' ? rebuild : undefined} /></SpoilerGate></Fold> : null}
    </>
  );
}

function SpoilerGate({enabled,label,children}:{enabled:boolean;label:string;children:React.ReactNode}){
  const [revealed,setRevealed]=useState(false);
  if(!enabled)return <>{children}</>;
  return <div className="col" style={{gap:8}}><section className="card row" style={{padding:16,justifyContent:'space-between',gap:10}}><span>{label}</span><button className="btn ghost sm" aria-expanded={revealed} onClick={()=>setRevealed(!revealed)}>{revealed?'Скрыть':'Показать'}</button></section>{revealed?children:null}</div>;
}

function GuideCard({ anime, episode, g, rebuild, skipFillers }: { anime: AnimeFull; episode: number; g: GuideLoad; rebuild: () => void; skipFillers?: (eps: number[]) => Promise<void> }) {
  const [skipping, setSkipping] = useState(false);
  const { user } = useAuth();
  const strict=readStrictSpoilers();
  const [spoil, setSpoil] = useState(() => strict || readGuideSpoilers());
  const guide = g.data?.guide;
  if (g.loading && !guide) return <Skeleton h={260} r={22} />;
  if (!guide) {
    // Раньше ошибка загрузки молча прятала весь блок (BUG-002)
    if (!g.error) return null;
    return (
      <section className="card col" style={{ padding: 20, gap: 14 }}>
        <h2 className="h2">Серии</h2>
        {isBusy(g.status) ? (
          <div className="row" style={{ gap: 14, alignItems: 'center' }}>
            <span className="muted grow" style={{ fontSize: 15 }}>Гайд сейчас собирается. Загляни через минуту.</span>
            <button className="btn ghost sm" disabled={g.loading} onClick={g.reload}>{g.loading ? 'Проверяю…' : 'Проверить снова'}</button>
          </div>
        ) : (
          <ErrorBox text={'Не удалось загрузить гайд: ' + g.error} retry={g.loading ? undefined : g.reload} />
        )}
      </section>
    );
  }
  const total = guide.total || anime.episodes?.count || 0;
  const hasArcs = guide.arcs.length > 0;
  const state = guideState(guide, !!user);
  if (!hasArcs && !guide.notes.length && !guide.fillers.length && state.kind === 'none') {
    if (total < 24) return null;
  }
  const retry = state.kind === 'partial' ? retryText(state.retryAfter) : null;
  const segments = guideTimeline({ ...guide, total });
  const skipCount = segments.filter(s => s.kind === 'filler' || s.kind === 'recap').reduce((n, s) => n + s.to - s.from + 1, 0);
  const hasSkip = skipCount > 0;
  const curIdx = guide.arcs.findIndex((x) => episode + 1 >= x.from && episode + 1 <= x.to);
  return (
    <section className="card col" style={{ padding: 20, gap: 16 }}>
      <div className="row" style={{ gap: 14 }}>
        <h2 className="h2">Серии</h2>
        {hasArcs || guide.notes.length ? (
          <button className="switch-btn" aria-pressed={spoil} onClick={() => { setSpoil(!spoil); if(!strict)saveGuideSpoilers(!spoil); }} style={{ marginLeft: 'auto', height: 40 }}>
            <Switch on={spoil} />Без спойлеров
          </button>
        ) : null}
        {user?.role === 'admin' ? (
          <button className="icon-btn" title="Собрать гайд заново" aria-label="Собрать гайд заново" disabled={g.loading} onClick={rebuild} style={{ marginLeft: hasArcs ? 0 : 'auto', opacity: g.loading ? 0.5 : undefined }}><I.refresh /></button>
        ) : null}
      </div>
      <div className="row" style={{ gap: 16 }}>
        <span style={{ fontSize: 18, fontWeight: 800, whiteSpace: 'nowrap' }}>{episode} / {total || '?'}</span>
        <ArcBar guide={{ ...guide, total }} episode={episode} height={12} />
      </div>
      {hasSkip ? <div className="guide-legend">
        <span><i style={{ background: 'var(--accent)' }} />Просмотрено</span>
        <span><i style={{ background: 'rgb(var(--ink) / 14%)' }} />Осталось</span>
        <span><i style={{ background: 'var(--yellow)' }} />Можно пропустить · {skipCount}</span>
      </div> : null}
      {(() => {
        const ahead = skipFillers ? fillersAhead(guide, episode, total || null) : [];
        if (!ahead.length) return null;
        return (
          <div className="row pl-skip">
            <span className="grow col" style={{ gap: 2, minWidth: 220 }}>
              <span style={{ fontWeight: 600 }}>Дальше филлеры: {rangeText(ahead)}</span>
            </span>
            <button className="btn ghost sm" disabled={skipping} onClick={async () => { setSkipping(true); await skipFillers!(ahead); setSkipping(false); }}>{skipping ? 'Засчитываю…' : 'Пропустить и засчитать'}</button>
          </div>
        );
      })()}
      {(hasArcs || hasSkip) ? (
        <div className="col" style={{ gap: 6 }}>
          {segments.map((s) => {
            const x = s.arcIndex === undefined ? undefined : guide.arcs[s.arcIndex];
            const skip = s.kind === 'filler' || s.kind === 'recap';
            const done = episode >= s.to;
            const now = episode + 1 >= s.from && episode + 1 <= s.to;
            const hidden = x && hideArcName(spoil,strict,episode,x,s.arcIndex!,curIdx);
            const len = s.to - s.from + 1;
            const tag = skip ? done ? 'Просмотрено · можно пропустить' : 'Можно пропустить' : done ? 'Просмотрено' : now ? `Сейчас · осталось ${s.to - episode} ${plural(s.to - episode, 'серия', 'серии', 'серий')}` : (x && s.to === x.to && showArcNote(spoil,episode,x) ? x.note : '') || '';
            const label = skip ? s.kind === 'recap' ? 'Пересказ' : len === 1 ? 'Филлер' : 'Филлеры' : x ? hidden ? `Арка ${s.arcIndex! + 1}` : x.name : 'Серии вне размеченных арок';
            return (
              <div key={s.from} className={`guide-row${skip ? ' guide-row-skip' : ''}${now ? ' guide-row-current' : ''}`}>
                <span className="guide-row-name"><i style={{ background: skip ? 'var(--yellow)' : done ? 'var(--accent)' : now ? 'var(--hi)' : 'rgb(var(--ink) / 25%)' }} /><span>{label}</span></span>
                <span className="guide-row-range">{episodeRange(s.from, s.to)}</span>
                <span className="guide-row-status" style={{ color: skip ? 'var(--yellow)' : done ? 'var(--green)' : now ? 'var(--hi)' : 'var(--faint)' }}>{tag}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{state.kind === 'guest-pending' ? 'Войди, чтобы увидеть арки.' : 'Арок пока нет.'}</p>
      )}
      {state.kind === 'partial' && user?.role === 'admin' ? (
        <div className="row" style={{ gap: 14, padding: '12px 16px', borderRadius: 14, background: 'rgb(var(--ink) / 4%)', alignItems: 'center' }}>
          <span className="col grow" style={{ gap: 4, fontSize: 14, color: 'var(--muted)', lineHeight: 1.4 }}>
            <span style={{ color: 'var(--text-2)', fontWeight: 600 }}>Гайд собран не полностью</span>
            <span>{partialText(state.missing)}</span>
            {retry ? <span>{retry}</span> : null}
            {g.error ? <span className={isBusy(g.status) ? undefined : 'err'}>{isBusy(g.status) ? 'Гайд сейчас собирается, загляни через минуту.' : 'Не удалось проверить: ' + g.error}</span> : null}
          </span>
          <button className="btn ghost sm" disabled={g.loading} onClick={g.reload} style={{ flexShrink: 0 }}>{g.loading ? 'Проверяю…' : 'Проверить снова'}</button>
        </div>
      ) : null}
      {!spoil && guide.notes.length ? (
        <div className="col" style={{ gap: 6, fontSize: 14, color: 'var(--muted)' }}>
          {guide.notes.filter(x => !/^(Филлеры, можно пропустить:|Пересказы, можно пропустить:)/.test(x)).slice(0, 3).map((x, i) => <span key={i}>{x}</span>)}
        </div>
      ) : null}
    </section>
  );
}

function Order({ a, guide, loading, rebuild }: { a: AnimeFull; guide?: Guide; loading: boolean; rebuild?: () => void }) {
  const [mode, setMode] = useState<'recommended' | 'release'>('recommended');
  const [all, setAll] = useState(false);
  const byId = new Map(a.viewingOrder.map(o => [o.id, o]));
  const recommended = guide?.recommendedOrder?.items;
  const advice = guide?.orderAdvice;
  const releases = [...byId.values()].sort((x, y) => (x.year ?? Infinity) - (y.year ?? Infinity));
  const rows = mode === 'recommended' && recommended ? recommended.flatMap(step => {
    const item = byId.get(step.id);
    return item ? [{ item, optional: step.optional, note: step.note }] : [];
  }) : releases.map(item => ({ item, optional: false, note: item.note }));
  const showRows = mode === 'release' || !!recommended || !advice?.length;
  return (
    <section className="card col" style={{ padding: 20, gap: 12 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <h2 className="h2 grow">Порядок просмотра</h2>
        <div className="seg guide-order-tabs" role="group" aria-label="Вариант порядка просмотра">
          <button aria-pressed={mode === 'recommended'} className={mode === 'recommended' ? 'guide-tab-active' : ''} onClick={() => setMode('recommended')}>Рекомендуемый</button>
          <button aria-pressed={mode === 'release'} className={mode === 'release' ? 'guide-tab-active' : ''} onClick={() => setMode('release')}>По году</button>
        </div>
        {rebuild ? <button className="icon-btn" title="Собрать гайд заново" aria-label="Собрать гайд заново" disabled={loading} onClick={rebuild}><I.refresh /></button> : null}
      </div>
      {mode === 'recommended' ? <>
        {advice?.length ? <ol className="guide-order-advice">{advice.map((step, i) => <li key={i}>{step}</li>)}</ol> : null}
        {!recommended && advice?.length && !loading ? <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setMode('release')}>Открыть список тайтлов</button> : null}
      </> : null}
      {showRows ? <div className="order-grid">
        {(all ? rows : rows.slice(0, 8)).map(({item: o, optional, note}, i) => (
          <Link key={o.id} to={'/anime/' + o.url} className="lift row" style={{ gap: 10, padding: 8, borderRadius: 14, background: o.current ? 'var(--accent-bg)' : undefined }} aria-current={o.current ? 'page' : undefined}>
            {mode === 'recommended' && recommended ? <span className="guide-order-number">{i + 1}</span> : null}
            <Poster src={o.poster} alt="" style={{ width: 44, borderRadius: 8, flexShrink: 0 }} />
            <span className="col grow" style={{ gap: 3 }}>
              <span style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25 }} className="clamp2">{o.title}</span>
              <span style={{ fontSize: 13, color: 'var(--muted)' }}>{[o.kind, o.year, o.current ? 'эта страница' : null].filter(Boolean).join(', ')}</span>
              {optional ? <span style={{ fontSize: 12, color: 'var(--yellow)' }}>Необязательно</span> : null}
              {note ? <span style={{ fontSize: 13, color: 'var(--muted)' }}>{note}</span> : null}
            </span>
          </Link>
        ))}
      </div> : null}
      {showRows && rows.length > 8 ? <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все ${rows.length}`}</button> : null}
    </section>
  );
}

function About({ a }: { a: AnimeFull }) {
  const [full, setFull] = useState(false);
  const text = a.description || 'Описания пока нет.';
  const long = text.length > 300;
  return (
    <section className="col" style={{ gap: 6, maxWidth: 760 }}>
      <p style={{ margin: 0, color: 'var(--text-2)', lineHeight: 1.6, whiteSpace: 'pre-line', fontSize: 15 }}>{full || !long ? text : text.slice(0, 280).replace(/\s\S*$/, '') + '…'}</p>
      {long ? <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setFull(!full)}>{full ? 'Свернуть' : 'Читать дальше'}</button> : null}
    </section>
  );
}

/** Таблица фактов о тайтле вместо россыпи чипов. */
function Facts({ a }: { a: AnimeFull }) {
  const rows: [string, React.ReactNode][] = [
    ['Длительность', a.durationMin ? `${a.durationMin} мин` : null],
    ['Сезон', a.season || (a.year ? String(a.year) : null)],
    ['Студия', a.studios.length ? a.studios.join(', ') : null],
    ['Режиссёр', a.directors?.length ? a.directors.slice(0, 2).join(', ') : null],
    ['Источник', a.source],
    ['Жанры', a.genres.length ? <span className="fact-links">{a.genres.map((g) => <Link key={g} to={'/catalog?genre=' + encodeURIComponent(g)}>{g}</Link>)}</span> : null],
  ];
  return (
    <dl className="facts">
      {rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

function Similar({ id }: { id: number }) {
  const r = useLoad(() => api.get<{ items: AnimeFull[] }>(`/api/anime/${id}/similar`), [id]);
  const { user } = useAuth();
  const toast = useToast();
  const prefs = usePrefs();
  const [off, setOff] = useState<Set<number>>(new Set());
  const items = (r.data?.items ?? []).filter((x) => !off.has(x.id) && !(prefs.hideExtras && isExtra(x.kind)));
  const notSimilar = async (x: AnimeFull) => {
    setOff((s) => new Set(s).add(x.id));
    try {
      await api.post('/api/rec-feedback', { animeId: x.id, otherId: id, title: x.title, poster: x.poster });
      toast({ text: `Убрали «${x.title}» из похожих`, action: { label: 'Вернуть', run: () => { setOff((s) => { const n = new Set(s); n.delete(x.id); return n; }); void api.del(`/api/rec-feedback/${x.id}/${id}`).catch(() => {}); } } });
    } catch (e: any) { setOff((s) => { const n = new Set(s); n.delete(x.id); return n; }); toast(e.message); }
  };
  if (!items.length) return null;
  return (
    <section className="sec">
      <SecHead title="Похожие" />
      <div className="grid5">
        {items.slice(0, 5).map((x) => (
          <PCard key={x.id} to={'/anime/' + x.url} poster={x.poster} title={x.title} meta={[x.kind, x.year].filter(Boolean).join(', ')} badge={x.rating ? <Rating v={x.rating} /> : undefined} onHide={user ? () => notSimilar(x) : undefined} hideLabel="Не похоже" />
        ))}
      </div>
    </section>
  );
}
