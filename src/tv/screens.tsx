// Экраны ТВ-версии: главная, тайтл, каталог, поиск, списки, расписание.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import type { AnimeCard, AnimeFull, Entry, ScheduleItem, Status } from '../../shared/types';
import { I, useLoad } from '../components/ui';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fullPoster } from '../lib/entry';
import { dayIndex, hhmm, MONTH_GEN, WD, WEEKDAY } from '../lib/format';
import { watchLink } from '../lib/watchLink';
import { Keyboard } from './Keyboard';
import { focusFirst } from './nav';
import { Btn, Grid, Loading, Option, Problem, Sheet, Shelf, Tabs, setLight, type CardData } from './ui';

type Mine = { status: Status; episode: number } | null;
type Cat = AnimeCard & { mine?: Mine };
type Sched = { now: number; items: (ScheduleItem & { mine: Mine })[] };

const tvTo = (url: string) => '/tv/anime/' + url;
const total = (n: number | null | undefined) => (n && n > 0 ? n : null);

/** Есть ли у тайтла плеер — тот же ответ, по которому сайт показывает плеер на странице тайтла.
 *  null — ещё неизвестно. Без плеера «Смотреть» привела бы на обычную страницу, где пульт не работает. */
function usePlayable(id: number | undefined): boolean | null {
  const r = useLoad(() => (id
    ? api.get<{ animeId: number; available: boolean }>('/api/playback/public-availability/' + id).then((x) => x.animeId === id && x.available).catch(() => false)
    : Promise.resolve(false)), [id]);
  return id ? r.data : false;
}

export const entryCard = (e: Entry): CardData => {
  const t = total(e.episodesTotal);
  return { key: e.animeId, to: tvTo(e.url), title: e.title, poster: e.poster, badge: t ? `${e.episode} / ${t}` : e.episode ? `${e.episode} сер.` : null, progress: t ? e.episode / t : null };
};
export const animeCard = (a: Cat): CardData => ({
  key: a.id, to: tvTo(a.url), title: a.title, poster: a.poster,
  badge: a.rating ? a.rating.toFixed(1) : null,
  note: [a.year, a.kind].filter(Boolean).join(' · ') || null,
});
const schedCard = (x: Sched['items'][number]): CardData => ({
  key: x.id + ':' + x.episode, to: tvTo(x.url), title: x.title, poster: x.poster, badge: hhmm(x.next), note: `Серия ${x.episode}${x.total && x.episode <= x.total ? ' из ' + x.total : ''}`,
});
const catalog = (o: Record<string, string | number | string[]>) => api.get<{ items: Cat[] }>('/api/anime/catalog' + qs(o)).then((r) => r.items);
const plural = (n: number, a: string, b: string, c: string) => { const m = n % 10, h = n % 100; return n + ' ' + (m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c); };

// ---------- Главная: «Продолжить» во весь экран ----------
export function TvHome() {
  const { user, ready } = useAuth();
  const watching = useLoad(() => (user ? api.get<{ items: Entry[] }>('/api/entries?status=watching').then((r) => r.items) : Promise.resolve([] as Entry[])), [user?.id]);
  const planned = useLoad(() => (user ? api.get<{ items: Entry[] }>('/api/entries?status=planned').then((r) => r.items) : Promise.resolve([] as Entry[])), [user?.id]);
  const sched = useLoad(() => api.get<Sched>('/api/schedule'), [user?.id]);
  const ongoing = useLoad(() => catalog({ status: 'ongoing', limit: 20 }), []);
  const popular = useLoad(() => catalog({ limit: 20 }), []);

  const sorted = useMemo(() => [...(watching.data || [])].sort((a, b) => b.updatedAt - a.updatedAt), [watching.data]);
  const lead = sorted[0];
  const today = dayIndex(Date.now() / 1000);
  const todayItems = (sched.data?.items || []).filter((x) => dayIndex(x.next) === today && (!user || x.mine) ).sort((a, b) => a.next - b.next);
  const todayAll = todayItems.length ? todayItems : (sched.data?.items || []).filter((x) => dayIndex(x.next) === today).sort((a, b) => a.next - b.next);

  if (!ready || (user && watching.loading && !watching.data)) return <Loading />;
  return (
    <div className="tv-page">
      {lead ? <ContinueHero e={lead} sched={sched.data} onChange={watching.reload} /> : <GuestHero a={popular.data?.[0]} signedIn={!!user} />}
      <div className="tv-shelves">
        {user ? <Shelf title="Смотрю" items={sorted.slice(lead ? 1 : 0).map(entryCard)} loading={watching.loading} /> : null}
        <Shelf title={user && todayItems.length ? 'Сегодня выходит у тебя' : 'Сегодня выходит'} items={todayAll.map(schedCard)} loading={sched.loading} />
        {user ? <Shelf title="Запланировано" items={(planned.data || []).map(entryCard)} loading={planned.loading} /> : null}
        <Shelf title="Онгоинги" items={(ongoing.data || []).map(animeCard)} loading={ongoing.loading} />
        <Shelf title="Популярное" items={(popular.data || []).map(animeCard)} loading={popular.loading} />
      </div>
    </div>
  );
}

function ContinueHero({ e, sched, onChange }: { e: Entry; sched: Sched | null; onChange: () => void }) {
  const full = useLoad(() => api.get<{ anime: AnimeFull }>('/api/anime/' + e.url).then((r) => r.anime), [e.url]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const playable = usePlayable(e.animeId);
  const actions = useRef<HTMLDivElement>(null);
  // Кнопка «Смотреть» исчезла, пока на ней был фокус, — переносим фокус на соседнюю
  useEffect(() => {
    if (playable === false && document.activeElement === document.body) actions.current?.querySelector<HTMLElement>('[data-tv]')?.focus();
  }, [playable]);
  const t = total(e.episodesTotal);
  const aired = e.episodesAired ?? t ?? e.episode + 1;
  const next = e.episode + 1;
  const caughtUp = next > aired;
  const coming = sched?.items.find((x) => x.id === e.animeId && !x.aired && x.next * 1000 > Date.now());
  const poster = fullPoster(e.poster) || e.poster;
  useEffect(() => { setLight(poster); }, [poster]);
  const plus = async () => {
    setBusy(true);
    try { await api.post('/api/entries/' + e.animeId + '/plus'); setNote(`Серия ${next} отмечена`); onChange(); } catch (err: any) { setNote(err.message); } finally { setBusy(false); }
  };
  return (
    <section className="tv-hero" data-tv-row="">
      <div className="tv-hero-text">
        <h1 className="tv-hero-title">{e.title}</h1>
        <p className="tv-hero-meta">
          {caughtUp ? (coming ? `Серия ${coming.episode} выйдет ${whenText(coming.next)}` : `Ты посмотрел все вышедшие серии`) : `Серия ${next}${t ? ' из ' + t : ''}`}
          {!caughtUp && t ? <span className="tv-dot">{plural(t - e.episode, 'серия осталась', 'серии осталось', 'серий осталось')}</span> : null}
        </p>
        {t ? <div className="tv-hero-prog" aria-hidden="true"><i style={{ width: Math.min(100, (e.episode / t) * 100) + '%' }} /></div> : null}
        {full.data?.description ? <p className="tv-hero-desc">{full.data.description}</p> : null}
        <div className="tv-hero-actions" ref={actions}>
          {!caughtUp && playable !== false ? <Btn kind="primary" icon={<I.play size={30} />} to={watchLink(e.url, true)} autoFocus top>Смотреть серию {next}</Btn> : null}
          {!caughtUp ? <Btn kind={playable === false ? 'primary' : undefined} icon={<I.check size={30} />} onClick={plus} disabled={busy} autoFocus={playable === false} top>Серия {next} просмотрена</Btn> : null}
          <Btn kind={caughtUp ? 'primary' : 'ghost'} icon={<I.info size={30} />} to={tvTo(e.url)} autoFocus={caughtUp} top>О тайтле</Btn>
        </div>
        <p className="tv-hero-note" role="status">{note || (!caughtUp && playable === false ? 'Плеера для этого тайтла пока нет — отмечай серии здесь' : '')}</p>
      </div>
      {poster ? <img className="tv-hero-poster" src={poster} alt="" /> : null}
    </section>
  );
}

function GuestHero({ a, signedIn }: { a?: Cat; signedIn: boolean }) {
  useEffect(() => { if (a?.poster) setLight(fullPoster(a.poster) || a.poster); }, [a?.poster]);
  if (!a) return <section className="tv-hero tv-hero-empty"><Loading /></section>;
  const poster = fullPoster(a.poster) || a.poster;
  return (
    <section className="tv-hero" data-tv-row="">
      <div className="tv-hero-text">
        <h1 className="tv-hero-title">{a.title}</h1>
        <p className="tv-hero-meta">Самое популярное сейчас{a.year ? <span className="tv-dot">{a.year}</span> : null}{a.kind ? <span className="tv-dot">{a.kind}</span> : null}</p>
        <p className="tv-hero-desc">{signedIn ? 'Начни смотреть что-нибудь — и здесь появится твоя следующая серия.' : 'Войди, и здесь будет твоя следующая серия: одно нажатие — и смотришь дальше.'}</p>
        <div className="tv-hero-actions">
          <Btn kind="primary" icon={<I.info size={30} />} to={tvTo(a.url)} autoFocus top>О тайтле</Btn>
          {!signedIn ? <Btn icon={<I.user size={30} />} to="/tv/login" top>Войти</Btn> : null}
        </div>
      </div>
      {poster ? <img className="tv-hero-poster" src={poster} alt="" /> : null}
    </section>
  );
}

function whenText(unix: number) {
  const d = dayIndex(unix) - dayIndex(Date.now() / 1000);
  return (d === 0 ? 'сегодня' : d === 1 ? 'завтра' : 'в ' + WEEKDAY[new Date(unix * 1000).getDay()].toLowerCase().replace('среда', 'среду').replace('пятница', 'пятницу').replace('суббота', 'субботу')) + ' в ' + hhmm(unix);
}

// ---------- Тайтл ----------
const STATUS: { id: Status; label: string }[] = [
  { id: 'watching', label: 'Смотрю' }, { id: 'planned', label: 'Запланировано' }, { id: 'completed', label: 'Просмотрено' },
  { id: 'paused', label: 'Отложено' }, { id: 'dropped', label: 'Брошено' },
];
const STATUS_NAME = Object.fromEntries(STATUS.map((s) => [s.id, s.label])) as Record<Status, string>;

export function TvTitle() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const r = useLoad(() => api.get<{ anime: AnimeFull; entry: Entry | null; favOnly?: boolean }>('/api/anime/' + id), [id, user?.id]);
  const animeId = r.data?.anime.id;
  const similar = useLoad(() => (animeId ? api.get<{ items: AnimeFull[] }>(`/api/anime/${animeId}/similar`).then((x) => x.items).catch(() => [] as AnimeFull[]) : Promise.resolve([] as AnimeFull[])), [animeId]);
  const [sheet, setSheet] = useState(false);
  const [note, setNote] = useState('');
  const playable = usePlayable(animeId);
  const a = r.data?.anime;
  const e = r.data?.entry ?? null;
  const poster = a ? fullPoster(a.poster) || a.poster : null;
  useEffect(() => { setLight(poster); }, [poster]);
  useEffect(() => { if (a && playable !== null) window.setTimeout(() => focusFirst(), 0); }, [a?.id, playable === null]);
  const close = useCallback(() => setSheet(false), []);
  if (r.error) return <Problem text={r.status === 404 ? 'Такого тайтла нет.' : 'Не удалось загрузить тайтл. ' + r.error} retry={r.reload} />;
  if (!a || playable === null) return <Loading />;

  const t = total(a.episodes?.count);
  const aired = a.episodes?.aired || t || 0;
  const next = (e?.episode ?? 0) + 1;
  const canWatchNext = !e || next <= Math.max(aired, 1);
  const watch = canWatchNext && playable;
  const setStatus = async (s: Status | null) => {
    setSheet(false);
    try {
      if (s === null) await api.del('/api/entries/' + a.id); else await api.put('/api/entries/' + a.id, { status: s });
      setNote(s ? 'Теперь в списке «' + STATUS_NAME[s] + '»' : 'Убрано из списков');
      r.reload();
    } catch (err: any) { setNote(err.message); }
  };
  const plus = async () => {
    try { await api.post('/api/entries/' + a.id + '/plus'); setNote(`Серия ${next} отмечена`); r.reload(); } catch (err: any) { setNote(err.message); }
  };
  const fav = async () => {
    const on = !(e?.favorite || r.data?.favOnly);
    try { await api.put('/api/favorites/' + a.id, { on }); setNote(on ? 'Добавлено в избранное' : 'Убрано из избранного'); r.reload(); } catch (err: any) { setNote(err.message); }
  };
  const isFav = !!(e?.favorite || r.data?.favOnly);
  const order = (a.viewingOrder || []).filter((v) => v.id !== a.id);

  return (
    <div className="tv-page">
      <section className="tv-hero tv-hero-title-page" data-tv-row="">
        <div className="tv-hero-text">
          <h1 className="tv-hero-title">{a.title}</h1>
          <p className="tv-hero-meta">
            {[a.year, a.kind, t ? plural(t, 'серия', 'серии', 'серий') : null, a.status].filter(Boolean).map((x, i) => <span key={i} className={i ? 'tv-dot' : undefined}>{x}</span>)}
            {a.rating ? <span className="tv-dot tv-rating"><I.star size={26} />{a.rating.toFixed(1)}</span> : null}
          </p>
          {e ? <p className="tv-hero-state">{STATUS_NAME[e.status]}{e.episode ? ` · просмотрено ${e.episode}${t ? ' из ' + t : ''}` : ''}</p> : null}
          {a.genres.length ? <p className="tv-genres">{a.genres.slice(0, 5).join(' · ')}</p> : null}
          <p className="tv-hero-desc">{a.description || 'Описания пока нет.'}</p>
          <div className="tv-hero-actions">
            {watch ? <Btn kind="primary" icon={<I.play size={30} />} to={watchLink(a.url, true)} autoFocus top>{e?.episode ? `Смотреть серию ${next}` : 'Смотреть'}</Btn> : null}
            {user && e && e.status === 'watching' && next <= Math.max(aired, 1) ? <Btn icon={<I.check size={30} />} onClick={plus} top>Серия {next} просмотрена</Btn> : null}
            {user ? <Btn icon={<I.bookmark size={30} />} onClick={() => setSheet(true)} autoFocus={!watch} top>{e ? STATUS_NAME[e.status] : 'В список'}</Btn> : <Btn icon={<I.user size={30} />} to="/tv/login" top>Войти, чтобы отмечать</Btn>}
            {user ? <Btn icon={isFav ? <I.heartFill size={30} /> : <I.heart size={30} />} onClick={fav} top label={isFav ? 'Убрать из избранного' : 'В избранное'}>{isFav ? 'В избранном' : 'В избранное'}</Btn> : null}
          </div>
          <p className="tv-hero-note" role="status">{note || (canWatchNext && !playable ? 'Плеера для этого тайтла пока нет' : '')}</p>
        </div>
        {poster ? <img className="tv-hero-poster" src={poster} alt="" /> : null}
      </section>
      <div className="tv-shelves">
        {order.length ? <Shelf title="Порядок просмотра" items={order.map((v) => ({ key: v.id, to: tvTo(v.url), title: v.title, poster: v.poster, note: v.year ? String(v.year) : null }))} /> : null}
        <Shelf title="Похожие" items={(similar.data || []).map(animeCard)} loading={similar.loading} />
      </div>
      {sheet ? (
        <Sheet title="Список" onClose={close}>
          {STATUS.map((s) => <Option key={s.id} on={e?.status === s.id} onClick={() => setStatus(s.id)}>{s.label}</Option>)}
          {e ? <Option onClick={() => setStatus(null)}>Убрать из списков</Option> : null}
        </Sheet>
      ) : null}
    </div>
  );
}

// ---------- Каталог ----------
type CatTab = 'popular' | 'ongoing' | 'top' | 'movie' | 'announce';
const CAT_TABS: { id: CatTab; label: string }[] = [
  { id: 'popular', label: 'Популярное' }, { id: 'ongoing', label: 'Онгоинги' }, { id: 'top', label: 'Лучшие' }, { id: 'movie', label: 'Фильмы' }, { id: 'announce', label: 'Анонсы' },
];
const catQuery = (t: CatTab): Record<string, string> =>
  t === 'ongoing' ? { status: 'ongoing' } : t === 'top' ? { sort: 'top' } : t === 'movie' ? { types: 'movie' } : t === 'announce' ? { status: 'announcement' } : {};

export function TvCatalog() {
  const [tab, setTab] = useState<CatTab>('popular');
  const [genre, setGenre] = useState<{ id: number; title: string } | null>(null);
  const [sheet, setSheet] = useState(false);
  const genres = useLoad(() => api.get<{ genres: { id: number; title: string }[] }>('/api/genres').then((r) => r.genres), []);
  const list = usePaged((offset) => catalog({ ...catQuery(tab), ...(genre ? { genres: String(genre.id) } : {}), limit: 42, offset }), [tab, genre?.id]);
  const close = useCallback(() => setSheet(false), []);
  return (
    <div className="tv-page tv-pad">
      <div className="tv-head">
        <h1 className="tv-h1">Каталог</h1>
        <Tabs items={CAT_TABS} value={tab} onChange={setTab} />
        <Btn icon={<I.layers size={28} />} onClick={() => setSheet(true)} top>{genre ? genre.title : 'Все жанры'}</Btn>
      </div>
      {list.error ? <Problem text={list.error} retry={list.reload} /> : <Grid items={list.items.map(animeCard)} onEnd={list.more} empty={list.loading ? undefined : 'Ничего не нашлось. Попробуй другой жанр.'} />}
      {list.loading ? <Loading /> : null}
      {sheet ? (
        <Sheet title="Жанр" onClose={close}>
          <div className="tv-opt-grid">
            <Option on={!genre} onClick={() => { setGenre(null); setSheet(false); }}>Все жанры</Option>
            {(genres.data || []).map((g) => <Option key={g.id} on={genre?.id === g.id} onClick={() => { setGenre(g); setSheet(false); }}>{g.title}</Option>)}
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

/** Постраничная загрузка: следующая страница — когда фокус дошёл до конца сетки. */
function usePaged(fetchPage: (offset: number) => Promise<Cat[]>, deps: unknown[]) {
  const [items, setItems] = useState<Cat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [n, setN] = useState(0);
  const busy = useRef(false);
  const gen = useRef(0);
  const load = useCallback((offset: number) => {
    const g = gen.current;
    busy.current = true;
    setLoading(true);
    fetchPage(offset)
      .then((page) => { if (g !== gen.current) return; setItems((old) => { const seen = new Set(old.map((x) => x.id)); return [...old, ...page.filter((x) => !seen.has(x.id))]; }); if (page.length < 20) setDone(true); })
      .catch((e) => g === gen.current && setError(e.message || 'Ошибка'))
      .finally(() => { if (g === gen.current) { busy.current = false; setLoading(false); } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { gen.current++; setItems([]); setDone(false); setError(null); load(0); }, [load, n]);
  const more = useCallback(() => { if (!busy.current && !done) load(items.length); }, [load, done, items.length]);
  return { items, loading, error, more, reload: () => setN((x) => x + 1) };
}

// ---------- Поиск ----------
export function TvSearch() {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<AnimeCard[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) { setItems(null); return; }
    setBusy(true);
    const t = window.setTimeout(() => {
      api.get<{ items: AnimeCard[] }>('/api/anime/search' + qs({ q: s, limit: 24 })).then((r) => setItems(r.items)).catch(() => setItems([])).finally(() => setBusy(false));
    }, 450);
    return () => window.clearTimeout(t);
  }, [q]);
  return (
    <div className="tv-page tv-pad tv-search">
      <div className="tv-search-left">
        <h1 className="tv-h1">Поиск</h1>
        <div className={'tv-query' + (q ? '' : ' is-empty')} aria-live="polite">{q || 'Название аниме'}<i className="tv-caret" /></div>
        <Keyboard onKey={(c) => setQ((v) => (v + c).slice(0, 60))} onErase={() => setQ((v) => v.slice(0, -1))} onClear={() => setQ('')} />
      </div>
      <div className="tv-search-right">
        {items === null ? <p className="tv-empty">Набери хотя бы две буквы — результаты появятся здесь.</p> : busy && !items.length ? <Loading /> : <Grid cols={4} items={items.map(animeCard)} empty={`По запросу «${q.trim()}» ничего нет.`} />}
      </div>
    </div>
  );
}

// ---------- Мои списки ----------
type ListTab = Status | 'favorite';
export function TvLists() {
  const { user } = useAuth();
  const [tab, setTab] = useState<ListTab>('watching');
  const all = useLoad(() => api.get<{ items: Entry[] }>('/api/entries').then((r) => r.items), [user?.id]);
  if (!user) return <Problem text="Списки появятся после входа." />;
  if (all.error) return <Problem text={all.error} retry={all.reload} />;
  const items = (all.data || []).filter((e) => (tab === 'favorite' ? e.favorite : e.status === tab)).sort((a, b) => b.updatedAt - a.updatedAt);
  const count = (t: ListTab) => (all.data || []).filter((e) => (t === 'favorite' ? e.favorite : e.status === t)).length;
  return (
    <div className="tv-page tv-pad">
      <div className="tv-head">
        <h1 className="tv-h1">Мои списки</h1>
        <Tabs items={[...STATUS.map((s) => ({ id: s.id as ListTab, label: s.label, count: all.data ? count(s.id) : undefined })), { id: 'favorite' as ListTab, label: 'Избранное', count: all.data ? count('favorite') : undefined }]} value={tab} onChange={setTab} />
      </div>
      {all.loading && !all.data ? <Loading /> : <Grid items={items.map(entryCard)} empty="В этом списке пока пусто." />}
    </div>
  );
}

// ---------- Расписание ----------
export function TvSchedule() {
  const { user } = useAuth();
  const s = useLoad(() => api.get<Sched>('/api/schedule'), [user?.id]);
  const today = dayIndex(Date.now() / 1000);
  const [day, setDay] = useState(String(today));
  const [mine, setMine] = useState(false);
  if (s.error) return <Problem text={s.error} retry={s.reload} />;
  const days = Array.from({ length: 7 }, (_, i) => today + i);
  const label = (d: number) => {
    if (d === today) return 'Сегодня';
    if (d === today + 1) return 'Завтра';
    const dt = new Date(d * 86400 * 1000);
    return WD[dt.getUTCDay()] + ', ' + dt.getUTCDate() + ' ' + MONTH_GEN[dt.getUTCMonth()].slice(0, 3);
  };
  const items = (s.data?.items || []).filter((x) => dayIndex(x.next) === Number(day) && (!mine || x.mine)).sort((a, b) => a.next - b.next);
  return (
    <div className="tv-page tv-pad">
      <div className="tv-head">
        <h1 className="tv-h1">Расписание</h1>
        <Tabs items={days.map((d) => ({ id: String(d), label: label(d) }))} value={day} onChange={setDay} />
        {user ? <Btn icon={mine ? <I.checkCircle size={28} /> : <I.list size={28} />} onClick={() => setMine((m) => !m)} top>{mine ? 'Только мои' : 'Все тайтлы'}</Btn> : null}
      </div>
      {s.loading && !s.data ? <Loading /> : <Grid items={items.map(schedCard)} empty={mine ? 'В этот день у тебя ничего не выходит.' : 'В этот день ничего не выходит.'} />}
    </div>
  );
}

// ---------- Профиль ----------
export function TvProfile() {
  const { user, logout } = useAuth();
  if (!user) return <Problem text="Ты не вошёл." />;
  return (
    <div className="tv-page tv-pad tv-profile">
      <h1 className="tv-h1">{user.name}</h1>
      <p className="tv-muted">@{user.login}</p>
      <div className="tv-hero-actions">
        <Btn icon={<I.globe size={30} />} href="/" autoFocus>Полная версия сайта</Btn>
        <Btn icon={<I.logout size={30} />} onClick={async () => { await logout(); location.href = '/tv'; }}>Выйти на этом телевизоре</Btn>
      </div>
    </div>
  );
}
