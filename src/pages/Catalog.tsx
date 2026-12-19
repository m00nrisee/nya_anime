import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { AnimeCard } from '../../shared/types';
import StorySearch from '../components/StorySearch';
import '../components/personal.css';
import { AnimeRow, AnimeTile, type Mine } from '../components/AnimeTile';
import { ErrorBox, I, Skeleton, Switch } from '../components/ui';
import { PageHead } from '../components/layout';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { FilterPop, Select } from '../components/ds';
import { RailPortal, useRailSlot } from '../components/SectionRail';

type Item = AnimeCard & { hooks: string | null; mine: Mine };
const PAGE = 36;
const LENS = [
  ['', 'Любая'],
  ['0-13', 'до 13'],
  ['14-30', '14–30'],
  ['31-100', '31–100'],
  ['101-', '100+'],
] as const;
const TYPES = [['tv', 'Сериал'], ['movie', 'Фильм'], ['ova', 'OVA'], ['ona', 'ONA'], ['special', 'Спешл']] as const;
const STATUS = [['released', 'Вышел'], ['ongoing', 'Онгоинг'], ['announcement', 'Анонс']] as const;
const SORTS = [['popular', 'По популярности'], ['top', 'Топ Yummy'], ['rating', 'По оценке'], ['year', 'Сначала новые'], ['title', 'По названию']] as const;
const Y = new Date().getFullYear();
const DECADES = [[String(Y), String(Y), 'Этот год'], [String(Y - 1), String(Y - 1), 'Прошлый год'], ['2020', String(Y), '2020-е'], ['2010', '2019', '2010-е'], ['2000', '2009', '2000-е'], ['1980', '1999', '80–90-е']] as const;
const RATINGS = ['', '7', '7.5', '8', '8.5', '9'];

/** preset — подраздел каталога с зафиксированным статусом: онгоинги или анонсы. */
export default function Catalog({ preset }: { preset?: 'ongoing' | 'announcement' }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [rolling, setRolling] = useState(false);
  const [sp, setSp] = useSearchParams();
  const [genres, setGenres] = useState<Genre[]>([]);
  const [groups, setGroups] = useState<{ id: number; title: string }[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(true);
  const [offset, setOffset] = useState(PAGE);
  const [view, setView] = useState<'grid' | 'list'>(() => (localStorage.getItem('catalog.view') as any) || 'grid');

  useEffect(() => {
    api.get<{ genres: Genre[]; groups?: { id: number; title: string }[] }>('/api/genres').then((r) => { setGenres(r.genres); setGroups(r.groups || []); }).catch(() => {});
  }, []);

  // Ссылки вида /catalog?genre=Драма (со страницы тайтла и топа) переводим в id жанров Yummy
  useEffect(() => {
    const names = sp.getAll('genre');
    if (!names.length || !genres.length) return;
    const n = new URLSearchParams(sp);
    n.delete('genre');
    for (const name of names) {
      const g = genres.find((x) => x.title.toLowerCase() === name.toLowerCase());
      if (g && !n.getAll('genres').includes(String(g.id))) n.append('genres', String(g.id));
    }
    setSp(n, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genres, sp]);

  const f = {
    genres: sp.getAll('genres'),
    exclude: sp.getAll('exclude_genres'),
    types: sp.getAll('types'),
    status: preset ? [preset] : sp.getAll('status'),
    len: sp.get('len') || '',
    sort: sp.get('sort') || 'popular',
    min: sp.get('min_rating') || '',
    from: sp.get('from_year') || '',
    to: sp.get('to_year') || '',
    hooks: sp.get('hooks') === '1',
    hide: sp.get('hide_watched') === '1',
  };
  const key = (preset || '') + '|' + sp.toString();

  const query = (offset: number) => {
    const [ef, et] = f.len ? f.len.split('-') : ['', ''];
    return qs({
      // «Сначала новые» — без анонсов: у них ещё нет ни одной серии. Анонсы — отдельным фильтром или в разделе «Анонсы».
      sort: f.sort, genres: f.genres, exclude_genres: f.exclude, types: f.types, status: f.sort === 'year' && !f.status.length ? ['released', 'ongoing'] : f.status, ep_from: ef, ep_to: et,
      min_rating: f.min, from_year: f.from, to_year: f.to, hooks: f.hooks, hide_watched: f.hide, limit: PAGE, offset,
    });
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api.get<{ items: Item[] }>('/api/anime/catalog' + query(0))
      .then((r) => { if (!alive) return; setItems(r.items); setOffset(PAGE); setMore(r.items.length > 0 || f.hooks || f.hide); })
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const r = await api.get<{ items: Item[] }>('/api/anime/catalog' + query(offset));
      const seen = new Set(items.map((x) => x.id));
      const fresh = r.items.filter((x) => !seen.has(x.id));
      setItems([...items, ...fresh]);
      setOffset(offset + PAGE);
      setMore(offset < 3000 && (r.items.length > 0 || f.hooks || f.hide));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  /** Случайный тайтл среди подходящих под фильтры: случайная страница из первых трёхсот, затем случайный элемент. */
  const random = async () => {
    setRolling(true);
    try {
      let pool: Item[] = [];
      for (const off of [Math.floor(Math.random() * 8) * PAGE, 0]) {
        pool = (await api.get<{ items: Item[] }>('/api/anime/catalog' + query(off))).items.filter((a) => a.mine?.status !== 'completed');
        if (pool.length) break;
      }
      if (pool.length) nav('/anime/' + pool[Math.floor(Math.random() * pool.length)].url);
      else setError('Под эти фильтры ничего не нашлось');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRolling(false);
    }
  };

  const set = (k: string, v: string | string[] | boolean) => {
    const n = new URLSearchParams(sp);
    n.delete(k);
    if (Array.isArray(v)) v.forEach((x) => n.append(k, x));
    else if (v === true) n.set(k, '1');
    else if (v) n.set(k, v);
    setSp(n, { replace: true });
  };
  const toggle = (k: 'genres' | 'types' | 'status', v: string) => set(k, f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v]);
  /** Жанр: показать с ним → исключить → снять. */
  const cycleGenre = (id: string) => {
    const n = new URLSearchParams(sp);
    const inc = n.getAll('genres'), exc = n.getAll('exclude_genres');
    n.delete('genres'); n.delete('exclude_genres');
    let i2 = inc.filter((x) => x !== id), e2 = exc.filter((x) => x !== id);
    if (inc.includes(id)) e2 = [...e2, id];
    else if (!exc.includes(id)) i2 = [...i2, id];
    i2.forEach((x) => n.append('genres', x));
    e2.forEach((x) => n.append('exclude_genres', x));
    setSp(n, { replace: true });
  };
  const dropExc = (id: string) => { const n = new URLSearchParams(sp); n.delete('exclude_genres'); f.exclude.filter((x) => x !== id).forEach((x) => n.append('exclude_genres', x)); setSp(n, { replace: true }); };

  const active = useMemo(() => {
    const out: { label: string; off: () => void; neg?: boolean }[] = [];
    if (f.hooks) out.push({ label: 'Цепляет с 1-й серии', off: () => set('hooks', false) });
    for (const g of f.genres) out.push({ label: genres.find((x) => String(x.id) === g)?.title || g, off: () => toggle('genres', g) });
    for (const g of f.exclude) out.push({ label: 'Без: ' + (genres.find((x) => String(x.id) === g)?.title || g), off: () => dropExc(g), neg: true });
    for (const t of f.types) out.push({ label: TYPES.find((x) => x[0] === t)?.[1] || t, off: () => toggle('types', t) });
    if (!preset) for (const s of f.status) out.push({ label: STATUS.find((x) => x[0] === s)?.[1] || s, off: () => toggle('status', s) });
    if (f.len) out.push({ label: 'Серий: ' + LENS.find((x) => x[0] === f.len)?.[1], off: () => set('len', '') });
    if (f.min) out.push({ label: 'Оценка от ' + f.min, off: () => set('min_rating', '') });
    if (f.from || f.to) out.push({ label: `Годы ${f.from || '…'}–${f.to || '…'}`, off: () => { const n = new URLSearchParams(sp); n.delete('from_year'); n.delete('to_year'); setSp(n, { replace: true }); } });
    if (f.hide) out.push({ label: 'Без просмотренных', off: () => set('hide_watched', false) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, genres]);

  const slot = useRailSlot();
  const resetAll = () => setSp(new URLSearchParams(f.sort !== 'popular' ? { sort: f.sort } : {}), { replace: true });
  const typeList = (
    <div className="optlist">
      {TYPES.map(([v, l]) => <button key={v} aria-pressed={f.types.includes(v)} onClick={() => toggle('types', v)}><span className="tick">{f.types.includes(v) ? <I.check size={12} /> : null}</span>{l}</button>)}
    </div>
  );
  const statusList = (
    <div className="optlist">
      {STATUS.map(([v, l]) => <button key={v} aria-pressed={f.status.includes(v)} onClick={() => toggle('status', v)}><span className="tick">{f.status.includes(v) ? <I.check size={12} /> : null}</span>{l}</button>)}
    </div>
  );
  const lenList = (
    <div className="optlist" role="radiogroup" aria-label="Длина">
      {LENS.map(([v, l]) => <button key={v} role="radio" aria-checked={f.len === v} onClick={() => set('len', v)}><span className="tick">{f.len === v ? <I.check size={12} /> : null}</span>{v ? l + ' серий' : l}</button>)}
    </div>
  );
  const ratingList = (
    <div className="optlist" role="radiogroup" aria-label="Оценка">
      {RATINGS.map((v) => <button key={v} role="radio" aria-checked={f.min === v} onClick={() => set('min_rating', v)}><span className="tick">{f.min === v ? <I.check size={12} /> : null}</span>{v ? <><I.star size={13} style={{ color: 'var(--yellow)' }} />от {v}</> : 'Любая'}</button>)}
    </div>
  );
  const yearsBox = (
    <>
      <div className="row" style={{ gap: 8 }}>
        <YearInput value={f.from} placeholder="1990" onSave={(v) => set('from_year', v)} label="С года" />
        <span className="muted">—</span>
        <YearInput value={f.to} placeholder={String(new Date().getFullYear())} onSave={(v) => set('to_year', v)} label="По год" />
      </div>
      <div className="fpop-chips">
        {DECADES.map(([a, b, l]) => <button key={l} className={'gchip' + (f.from === a && f.to === b ? ' inc' : '')} onClick={() => { const n = new URLSearchParams(sp); n.set('from_year', a); n.set('to_year', b); setSp(n, { replace: true }); }}>{l}</button>)}
      </div>
    </>
  );
  const hideBtn = user ? (
    <button className={'fpop-btn' + (f.hide ? ' on' : '')} aria-pressed={f.hide} onClick={() => set('hide_watched', !f.hide)}>
      <Switch on={f.hide} />Без просмотренных
    </button>
  ) : null;

  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <PageHead
        title={preset === 'ongoing' ? 'Онгоинги' : preset === 'announcement' ? 'Анонсы' : 'Каталог'}
        side={
          <>
            {preset === 'announcement' && user ? <Link className="btn ghost sm" to="/reports">Сводка недели</Link> : null}
            <button className="btn ghost sm" disabled={rolling} onClick={random} title="Случайный тайтл с учётом фильтров"><I.shuffle size={15} />Случайное</button>
            <Select label="Сортировка" size="sm" value={f.sort || 'popular'} onChange={(v) => set('sort', v === 'popular' ? '' : v)} options={SORTS.map(([v, l]) => ({ value: v, label: l }))} />
            <div className="seg" role="radiogroup" aria-label="Вид">
              <button role="radio" aria-checked={view === 'grid'} aria-label="Сетка" onClick={() => { setView('grid'); localStorage.setItem('catalog.view', 'grid'); }}><I.grid size={14} /></button>
              <button role="radio" aria-checked={view === 'list'} aria-label="Список" onClick={() => { setView('list'); localStorage.setItem('catalog.view', 'list'); }}><I.list size={14} /></button>
            </div>
          </>
        }
      />
      <div className="col" style={{ gap: 16 }}>
        {slot ? (
          <RailPortal>
            <div className="sf" role="group" aria-label="Фильтры">
              <div className="sf-head"><b>Фильтры</b>{active.length ? <button className="link" onClick={resetAll}>Сбросить</button> : null}</div>
              <SfGroup title="Жанры" count={f.genres.length + f.exclude.length}><GenrePicker genres={genres} groups={groups} inc={f.genres} exc={f.exclude} onCycle={cycleGenre} /></SfGroup>
              <SfGroup title="Тип" count={f.types.length} open>{typeList}</SfGroup>
              {preset ? null : <SfGroup title="Статус" count={f.status.length} open>{statusList}</SfGroup>}
              <SfGroup title="Серий" count={f.len ? 1 : 0}>{lenList}</SfGroup>
              <SfGroup title="Оценка" count={f.min ? 1 : 0}>{ratingList}</SfGroup>
              <SfGroup title="Годы" count={f.from || f.to ? 1 : 0}>{yearsBox}</SfGroup>
              {hideBtn}
            </div>
          </RailPortal>
        ) : (
        <div className="fbar" role="group" aria-label="Фильтры">
          <FilterPop label="Жанры" wide count={f.genres.length + f.exclude.length} onReset={() => { const n = new URLSearchParams(sp); n.delete('genres'); n.delete('exclude_genres'); setSp(n, { replace: true }); }}>
            <GenrePicker genres={genres} groups={groups} inc={f.genres} exc={f.exclude} onCycle={cycleGenre} />
          </FilterPop>
          <FilterPop label="Тип" count={f.types.length} onReset={() => set('types', [])}>{typeList}</FilterPop>
          {preset ? null : <FilterPop label="Статус" count={f.status.length} onReset={() => set('status', [])}>{statusList}</FilterPop>}
          <FilterPop label="Серий" count={f.len ? 1 : 0} onReset={() => set('len', '')}>{lenList}</FilterPop>
          <FilterPop label="Оценка" count={f.min ? 1 : 0} onReset={() => set('min_rating', '')}>{ratingList}</FilterPop>
          <FilterPop label="Годы" count={f.from || f.to ? 1 : 0} onReset={() => { const n = new URLSearchParams(sp); n.delete('from_year'); n.delete('to_year'); setSp(n, { replace: true }); }}>{yearsBox}</FilterPop>
          {hideBtn}
          {active.length ? <button className="link" style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }} onClick={resetAll}>Сбросить всё</button> : null}
        </div>
        )}
        {user ? <details><summary className="link" style={{ cursor: 'pointer', marginBottom: 10 }}>Поиск по сюжету</summary><StorySearch /></details> : null}
        {active.length ? (
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            {active.map((c) => (
              <button key={c.label} className={'chip ' + (c.neg ? 'red' : 'accent')} onClick={c.off} style={{ border: 0, cursor: 'pointer', gap: 6 }} aria-label={'Убрать фильтр: ' + c.label}>
                {c.label}<I.x size={12} />
              </button>
            ))}
          </div>
        ) : null}
        {error ? <ErrorBox text={error} retry={() => setSp(new URLSearchParams(sp))} /> : null}
        {!loading && !error && !items.length ? <div className="empty">Ничего не нашлось</div> : null}
        {view === 'grid' ? (
          <div className="grid6">
            {items.map((a) => <AnimeTile key={a.id} a={a} mine={a.mine} />)}
            {loading ? Array.from({ length: 12 }, (_, i) => <Skeleton key={'s' + i} h={300} r={14} />) : null}
          </div>
        ) : (
          <div className="col" style={{ gap: 10 }}>
            {items.map((a) => <AnimeRow key={a.id} a={a} mine={a.mine} />)}
            {loading ? Array.from({ length: 6 }, (_, i) => <Skeleton key={'s' + i} h={190} r={14} />) : null}
          </div>
        )}
        {more && items.length && !loading ? <button className="btn ghost" style={{ alignSelf: 'center' }} onClick={loadMore}>Показать ещё</button> : null}
      </div>
    </main>
  );
}

/** Группа фильтров в боковой колонке: заголовок со счётчиком, раскрывается по нажатию. */
function SfGroup({ title, count, open, children }: { title: string; count: number; open?: boolean; children: ReactNode }) {
  return (
    <details className="sf-group" open={open || count > 0}>
      <summary><span>{title}</span>{count ? <b className="sf-count">{count}</b> : null}<I.chevron size={14} /></summary>
      <div className="sf-body">{children}</div>
    </details>
  );
}

type Genre = { id: number; title: string; group?: number | null; parent?: number | null };

/** Жанры по группам, как в каталоге Yummy. Нажатие: включить → исключить → снять. */
function GenrePicker({ genres, groups, inc, exc, onCycle }: { genres: Genre[]; groups: { id: number; title: string }[]; inc: string[]; exc: string[]; onCycle: (id: string) => void }) {
  const [q, setQ] = useState('');
  const shown = q ? genres.filter((g) => g.title.toLowerCase().includes(q.toLowerCase())) : genres;
  // Поджанры (parent) показываем в группе родителя
  const groupOf = (g: Genre): number => (g.group ?? genres.find((x) => x.id === g.parent)?.group ?? -3) as number;
  const sections = groups.length ? groups.map((gr) => ({ title: gr.title, items: shown.filter((g) => groupOf(g) === gr.id) })) : [{ title: '', items: shown }];
  const chip = (g: Genre) => {
    const id = String(g.id);
    const st = inc.includes(id) ? 'inc' : exc.includes(id) ? 'exc' : '';
    return (
      <button key={g.id} className={'gchip ' + st} aria-pressed={st === 'inc' ? true : st === 'exc' ? 'mixed' : false} onClick={() => onCycle(id)}
        title={st === 'inc' ? 'Нажми ещё раз, чтобы исключить' : st === 'exc' ? 'Нажми, чтобы снять' : 'Показать только с этим жанром'}>
        {st === 'inc' ? <I.check size={12} /> : st === 'exc' ? <I.x size={12} /> : null}{g.title}
      </button>
    );
  };
  return (
    <>
      <label className="sel-search" style={{ marginBottom: 0 }}>
        <I.search size={15} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти жанр" aria-label="Найти жанр" />
      </label>
      <div className="fpop-legend"><span>Нажатие — показать с жанром</span><span>Второе — исключить</span><span>Третье — снять</span></div>
      {sections.map((s) => s.items.length ? (
        <div key={s.title || 'all'} className="fpop-group">
          {s.title ? <h4>{s.title}</h4> : null}
          <div className="fpop-chips">{s.items.map(chip)}</div>
        </div>
      ) : null)}
      {!shown.length ? <div className="muted" style={{ fontSize: 13 }}>Такого жанра нет</div> : null}
    </>
  );
}

function YearInput({ value, placeholder, onSave, label }: { value: string; placeholder: string; onSave: (v: string) => void; label: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input className="field" aria-label={label} inputMode="numeric" maxLength={4} value={v} placeholder={placeholder}
      onChange={(e) => setV(e.target.value.replace(/\D/g, ''))}
      onBlur={() => v !== value && (v === '' || v.length === 4) && onSave(v)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      style={{ height: 36, textAlign: 'center' }} />
  );
}
