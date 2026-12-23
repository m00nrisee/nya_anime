import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { HistoryItem, HistoryPage, PeriodStats } from '../../shared/platform';
import type { Entry } from '../../shared/types';
import { hhmm, plural } from '../lib/format';
import { HISTORY_TABS, PageHead, SectionNav, TabLinks } from '../components/layout';
import { api, qs } from '../lib/api';
import { PRESETS, bucketFor, dayLabel, groupByDay, hours, orNoData, pointLabel, presetRange, validRange, type PeriodPreset } from '../lib/platform';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import './platform.css';
import { DateField, Select, useConfirm } from '../components/ds';

export default function History() {
  const [params, setParams] = useSearchParams();
  const [preset, setPreset] = useState<PeriodPreset>('30d');
  const [custom, setCustom] = useState(() => presetRange('30d'));
  const range = preset === 'custom' ? { ...custom, bucket: bucketFor(custom.from, custom.to) } : presetRange(preset);
  const stats = useLoad(() => api.get<PeriodStats>('/api/stats/period' + qs(range)), [range.from, range.to, range.bucket]);
  return (
    <main className="wrap col pl-page">
      <PageHead title="История" side={<TabLinks label="История" tabs={HISTORY_TABS} />} />
      <SectionNav items={[{ id: 'h-stats', label: 'Статистика' }, { id: 'h-feed', label: 'Лента просмотров' }]} />
      <div id="h-stats" className="anchor col" style={{ gap: 'inherit' }}>
      <PeriodPicker preset={preset} setPreset={setPreset} custom={custom} setCustom={setCustom} />
      {stats.error ? <ErrorBox text={stats.error} retry={stats.reload} /> : null}
      {stats.loading && !stats.data ? <Skeleton h={320} r={22} /> : null}
      {stats.data ? <StatsView s={stats.data} /> : null}
      </div>
      <div id="h-feed" className="anchor" />
      <HistoryList animeId={Number(params.get('anime')) || null} setAnime={(id) => setParams(id ? { anime: String(id) } : {}, { replace: true })} />
    </main>
  );
}

function PeriodPicker({ preset, setPreset, custom, setCustom }: { preset: PeriodPreset; setPreset: (p: PeriodPreset) => void; custom: { from: string; to: string }; setCustom: (c: { from: string; to: string; bucket: 'day' }) => void }) {
  const [draft, setDraft] = useState(custom);
  const error = preset === 'custom' ? validRange(draft.from, draft.to) : null;
  return (
    <div className="row pl-period">
      <div className="seg" role="radiogroup" aria-label="Период">
        {PRESETS.map((p) => <button key={p.id} role="radio" aria-checked={preset === p.id} onClick={() => setPreset(p.id)}>{p.label}</button>)}
        <button role="radio" aria-checked={preset === 'custom'} onClick={() => setPreset('custom')}>Свой период</button>
      </div>
      {preset === 'custom' ? (
        <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (!error) setCustom({ ...draft, bucket: 'day' }); }}>
          <DateField label="Начало периода" value={draft.from} max={draft.to || undefined} onChange={(v) => setDraft({ ...draft, from: v })} />
          <span className="muted">—</span>
          <DateField label="Конец периода" value={draft.to} min={draft.from || undefined} onChange={(v) => setDraft({ ...draft, to: v })} />
          <button className="btn ghost sm" disabled={!!error}>Показать</button>
          {error ? <span className="err" style={{ fontSize: 14 }}>{error}</span> : null}
        </form>
      ) : null}
    </div>
  );
}

const GENRE_COLORS = ['#ff7d92', '#ffd86b', '#7fb8ff', '#3ecf8e', '#b58cff', '#ff9f43', '#5fd4d0', '#f78fd8'];

function StatsView({ s }: { s: PeriodStats }) {
  const max = Math.max(1, ...s.series.map((p) => p.episodes ?? 0));
  const cards: { l: string; v: string | number; c: string; ico: React.ReactNode }[] = [
    { l: 'серий просмотрено', v: orNoData(s.episodes), c: '#ff7d92', ico: <I.play size={18} /> },
    { l: 'часов в аниме', v: orNoData(s.minutes, hours), c: '#ffd86b', ico: <I.clock size={18} /> },
    { l: 'разных тайтлов', v: orNoData(s.titles), c: '#7fb8ff', ico: <I.film size={18} /> },
    { l: 'тайтлов досмотрено', v: orNoData(s.completed), c: '#3ecf8e', ico: <I.check size={18} /> },
    { l: 'дней с просмотром', v: orNoData(s.activeDays), c: '#b58cff', ico: <I.calendar size={18} /> },
    { l: 'филлеров пропущено', v: orNoData(s.skippedFillers), c: '#ff9f43', ico: <I.bolt size={18} /> },
  ];
  return (
    <section className="col" style={{ gap: 16 }}>
      {s.coverage === 'none' ? (
        <div className="empty dashed">За этот период истории нет{s.historySince ? ` — она ведётся с ${dayLabel(s.historySince)}` : ': отмечай серии в трекере, и здесь появится статистика'}.</div>
      ) : s.coverage === 'partial' ? (
        <p className="muted pl-note">История ведётся с {({ Сегодня: 'сегодняшнего дня', Вчера: 'вчерашнего дня' } as Record<string, string>)[dayLabel(s.historySince!)] ?? dayLabel(s.historySince!)}</p>
      ) : null}
      <div className="pf-tiles pl-tiles">
        {cards.map((t) => (
          <div key={t.l} className={'pf-tile' + (t.v === 'нет данных' ? ' nodata' : '')} style={{ ['--c' as string]: t.c }}>
            <span className="pf-tile-ico">{t.ico}</span>
            <b>{t.v}</b><span>{t.l}</span>
          </div>
        ))}
      </div>
      <div className="pl-columns">
        <section className="card col pl-card">
          <h2 className="h3 row" style={{ gap: 8 }}><span className="pl-h-ico" style={{ ['--c' as string]: '#ff7d92' }}><I.chart size={15} /></span>Серии {s.bucket === 'day' ? 'по дням' : s.bucket === 'week' ? 'по неделям' : 'по месяцам'}</h2>
          <div className="pl-chart" role="img" aria-label={`График серий: ${s.series.filter((p) => p.episodes).length} интервалов с просмотром`}>
            {s.series.map((p) => (
              <div key={p.key} className="pl-col" title={`${pointLabel(p.key, s.bucket)}: ${p.episodes === null ? 'нет данных' : p.episodes + ' сер.'}`}>
                <div className={'pl-bar' + (p.episodes === null ? ' none' : '')} style={{ height: p.episodes ? Math.max(3, (p.episodes / max) * 120) : p.episodes === null ? 120 : 2 }} />
              </div>
            ))}
          </div>
          <div className="row pl-axis muted">
            <span>{pointLabel(s.series[0]?.key ?? s.from, s.bucket)}</span>
            <span>{pointLabel(s.series[s.series.length - 1]?.key ?? s.to, s.bucket)}</span>
          </div>
          {s.series.some((p) => p.episodes === null) ? <span className="muted pl-legend"><i className="pl-swatch none" />нет данных</span> : null}
        </section>
        <section className="card col pl-card">
          <h2 className="h3 row" style={{ gap: 8 }}><span className="pl-h-ico" style={{ ['--c' as string]: '#7fb8ff' }}><I.palette size={15} /></span>Жанры за период</h2>
          {s.genres.length ? s.genres.map((g, i) => (
            <div className="wrapped-genre" key={g.name}><span>{g.name}</span><span className="muted">{g.count}</span><div className="bar"><i style={{ width: (g.count / s.genres[0].count) * 100 + '%', background: GENRE_COLORS[i % GENRE_COLORS.length] }} /></div></div>
          )) : <span className="muted">{s.coverage === 'none' ? 'Нет данных.' : 'В этом периоде нет просмотров.'}</span>}
        </section>
      </div>
    </section>
  );
}

type TitleDay = { key: string; title: string | null; url: string | null; poster: string | null; items: HistoryItem[]; min: number; max: number; last: number; minutes: number; fillers: number };
/** Серии одного дня, собранные по тайтлам: одна карточка на тайтл. */
function byTitle(items: HistoryItem[]): TitleDay[] {
  const map = new Map<string, TitleDay>();
  for (const it of items) {
    const key = String(it.animeId);
    const t = map.get(key) ?? { key, title: it.title, url: it.url, poster: it.poster, items: [], min: it.episode, max: it.episode, last: it.at, minutes: 0, fillers: 0 };
    map.set(key, t);
    t.items.push(it);
    t.min = Math.min(t.min, it.episode); t.max = Math.max(t.max, it.episode); t.last = Math.max(t.last, it.at);
    t.minutes += it.minutes ?? 0; if (it.fillerSkipped) t.fillers++;
  }
  for (const t of map.values()) t.items.sort((x, y) => x.episode - y.episode);
  return [...map.values()];
}

function HistoryList({ animeId, setAnime }: { animeId: number | null; setAnime: (id: number | null) => void }) {
  const toast = useToast();
  const entries = useLoad(() => api.get<{ items: Entry[] }>('/api/entries'), []);
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'more' | 'error'>('loading');
  const load = async (after: string | null, replace: boolean) => {
    setState(replace ? 'loading' : 'more');
    try {
      const r = await api.get<HistoryPage>('/api/history' + qs({ limit: 50, cursor: after, animeId }));
      setItems((prev) => (replace ? r.items : [...prev, ...r.items]));
      setCursor(r.nextCursor);
      setState('ready');
    } catch (e) {
      if (replace) setState('error'); else { setState('ready'); toast(e instanceof Error ? e.message : 'Не удалось загрузить'); }
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(null, true); }, [animeId]);
  const titles = useMemo(() => (entries.data?.items ?? []).slice().sort((a, b) => a.title.localeCompare(b.title, 'ru')), [entries.data]);
  const groups = groupByDay(items);
  const confirm = useConfirm();
  const removeOne = async (id: number) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
    try { await api.del('/api/history/' + id); toast({ text: 'Запись удалена из истории', kind: 'success' }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); void load(null, true); }
  };
  const removeMany = async () => {
    const title = animeId ? titles.find((t) => t.animeId === animeId)?.title ?? 'этого тайтла' : null;
    if (!(await confirm(animeId ? { title: `Удалить историю «${title}»?`, text: 'Записи о просмотренных сериях этого тайтла пропадут из истории и статистики. Сам тайтл в трекере останется.', ok: 'Удалить', danger: true }
      : { title: 'Удалить всю историю просмотров?', text: 'Статистика, итоги года и часть достижений обнулятся. Трекер останется как есть. Отменить нельзя.', ok: 'Удалить всё', danger: true }))) return;
    try {
      const r = await api.del<{ removed: number }>('/api/history' + qs(animeId ? { animeId } : { confirm: 'УДАЛИТЬ' }));
      toast({ text: `Удалено записей: ${r.removed}`, kind: 'success' });
      void load(null, true);
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  return (
    <section className="col" style={{ gap: 14 }}>
      <div className="row pl-head">
        <h2 className="h2">Лента просмотров</h2>
        <Select<number> label="Тайтл" search value={animeId ?? 0} onChange={(v) => setAnime(v || null)} style={{ width: 300, maxWidth: '100%' }}
          options={[{ value: 0, label: 'Все тайтлы' }, ...(animeId && !titles.some((t) => t.animeId === animeId) ? [{ value: animeId, label: 'Выбранный тайтл' }] : []), ...titles.map((t) => ({ value: t.animeId, label: t.title }))]} />
        {items.length ? <button className="btn ghost sm" onClick={removeMany}><I.trash size={14} />{animeId ? 'Удалить историю тайтла' : 'Очистить историю'}</button> : null}
      </div>
      {state === 'error' ? <ErrorBox text="Не удалось загрузить историю" retry={() => load(null, true)} /> : null}
      {state === 'loading' ? <Skeleton h={200} r={20} /> : null}
      {state !== 'loading' && state !== 'error' && !items.length ? (
        <div className="empty dashed">{animeId ? 'По этому тайтлу записей нет.' : 'История пуста. Отмечай серии кнопкой «+1 серия» — они появятся здесь.'} Записи, импортированные из других сервисов, в ленту не попадают: даты не выдумываются.</div>
      ) : null}
      {groups.map((g) => (
        <section key={g.day} className="col" style={{ gap: 10 }}>
          <h3 className="pl-day">{dayLabel(g.day)}<span className="faint">{g.items.length} {plural(g.items.length, 'серия', 'серии', 'серий')}</span></h3>
          <div className="hc-grid">
            {byTitle(g.items).map((t) => (
              <article key={t.key} className="hc-card">
                <Link to={t.url ? '/anime/' + t.url : '#'} className="hc-frame" aria-label={(t.title ?? 'Тайтл') + ': ' + (t.items.length > 1 ? `серии ${t.min}–${t.max}` : `${t.min}-я серия`)}>
                  {t.poster ? <img className="hc-bg" src={t.poster} alt="" loading="lazy" /> : null}
                  <span className="hc-shade" />
                  {t.poster ? <img className="hc-cover" src={t.poster} alt="" loading="lazy" /> : null}
                  <span className="hc-top"><I.clock size={12} />{hhmm(t.last)}{t.items.length > 1 ? <b className="hc-count">×{t.items.length}</b> : null}</span>
                  <span className="hc-info">
                    <span className="hc-ep">{t.items.length > 1 ? `Серии ${t.min}–${t.max}` : `${t.min}-я серия`}</span>
                    <span className="hc-title">{t.title ?? 'Название недоступно'}</span>
                    {t.minutes || t.fillers ? <span className="hc-meta">{t.minutes ? `${t.minutes} мин` : ''}{t.minutes && t.fillers ? ' · ' : ''}{t.fillers ? `${t.fillers} ${plural(t.fillers, 'филлер', 'филлера', 'филлеров')} пропущено` : ''}</span> : null}
                  </span>
                  <span className="hc-play" aria-hidden="true"><I.play size={16} /></span>
                </Link>
                <div className="hc-eps">
                  {t.items.map((it) => (
                    <span key={it.id} className={'hc-epchip' + (it.fillerSkipped ? ' filler' : '')} title={(it.fillerSkipped ? 'Филлер пропущен · ' : '') + hhmm(it.at)}>
                      {it.episode}
                      <button aria-label={`Удалить ${it.episode}-ю серию из истории`} onClick={() => removeOne(it.id)}><I.x size={10} /></button>
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
      {cursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} disabled={state === 'more'} onClick={() => load(cursor, false)}>{state === 'more' ? 'Загружаю…' : 'Показать ещё'}</button> : null}
    </section>
  );
}
