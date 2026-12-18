import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { HistoryItem, HistoryPage, PeriodStats } from '../../shared/platform';
import type { Entry } from '../../shared/types';
import { api, qs } from '../lib/api';
import { PRESETS, bucketFor, dayLabel, groupByDay, hours, orNoData, pointLabel, presetRange, validRange, type PeriodPreset } from '../lib/platform';
import { ErrorBox, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import './platform.css';

export default function History() {
  const [params, setParams] = useSearchParams();
  const [preset, setPreset] = useState<PeriodPreset>('30d');
  const [custom, setCustom] = useState(() => presetRange('30d'));
  const range = preset === 'custom' ? { ...custom, bucket: bucketFor(custom.from, custom.to) } : presetRange(preset);
  const stats = useLoad(() => api.get<PeriodStats>('/api/stats/period' + qs(range)), [range.from, range.to, range.bucket]);
  return (
    <main className="wrap col pl-page">
      <div className="row pl-head">
        <div className="col" style={{ gap: 6 }}>
          <h1 className="h1">История и статистика</h1>
          <p className="muted" style={{ margin: 0 }}>Что и когда ты отмечал в трекере. Видно только тебе.</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn ghost sm" to="/tracker">Трекер</Link>
          <Link className="btn ghost sm" to="/wrapped">Nya Wrapped</Link>
        </div>
      </div>
      <PeriodPicker preset={preset} setPreset={setPreset} custom={custom} setCustom={setCustom} />
      {stats.error ? <ErrorBox text={stats.error} retry={stats.reload} /> : null}
      {stats.loading && !stats.data ? <Skeleton h={320} r={12} /> : null}
      {stats.data ? <StatsView s={stats.data} /> : null}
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
          <label className="sr-only" htmlFor="pl-from">С</label>
          <input id="pl-from" className="field pl-date" type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          <span className="muted">—</span>
          <label className="sr-only" htmlFor="pl-to">По</label>
          <input id="pl-to" className="field pl-date" type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          <button className="btn ghost sm" disabled={!!error}>Показать</button>
          {error ? <span className="err" style={{ fontSize: 14 }}>{error}</span> : null}
        </form>
      ) : null}
    </div>
  );
}

function StatsView({ s }: { s: PeriodStats }) {
  const max = Math.max(1, ...s.series.map((p) => p.episodes ?? 0));
  const cards: [string, string | number][] = [
    ['Засчитано серий', orNoData(s.episodes)],
    ['Часов по длительности', orNoData(s.minutes, hours)],
    ['Тайтлов', orNoData(s.titles)],
    ['Завершено тайтлов', orNoData(s.completed)],
    ['Дней с просмотром', orNoData(s.activeDays)],
    ['Пропущено филлеров', orNoData(s.skippedFillers)],
  ];
  return (
    <section className="col" style={{ gap: 16 }}>
      {s.coverage === 'none' ? (
        <div className="empty dashed">За этот период истории нет{s.historySince ? ` — она ведётся с ${dayLabel(s.historySince)}` : ': отмечай серии в трекере, и здесь появится статистика'}.</div>
      ) : s.coverage === 'partial' ? (
        <p className="muted pl-note">История ведётся с {dayLabel(s.historySince!)}. Более ранние дни показаны как «нет данных», а не как ноль.</p>
      ) : null}
      <div className="pl-stats">
        {cards.map(([label, value]) => <div key={label} className="card pl-stat"><span className="muted">{label}</span><strong className={value === 'нет данных' ? 'pl-nodata' : undefined}>{value}</strong></div>)}
      </div>
      <div className="pl-columns">
        <section className="card col pl-card">
          <h2 className="h3">Серии {s.bucket === 'day' ? 'по дням' : s.bucket === 'week' ? 'по неделям' : 'по месяцам'}</h2>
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
          <h2 className="h3">Жанры за период</h2>
          {s.genres.length ? s.genres.map((g) => (
            <div className="wrapped-genre" key={g.name}><span>{g.name}</span><span className="muted">{g.count}</span><div className="bar"><i style={{ width: (g.count / s.genres[0].count) * 100 + '%' }} /></div></div>
          )) : <span className="muted">{s.coverage === 'none' ? 'Нет данных.' : 'В этом периоде нет просмотров.'}</span>}
        </section>
      </div>
      <p className="muted pl-note">Время считается по длительности отмеченных серий целиком, включая заставки. Явно пропущенные филлеры засчитываются как просмотренные и показаны отдельно. Повторная отметка той же серии не суммируется.</p>
    </section>
  );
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
  return (
    <section className="col" style={{ gap: 14 }}>
      <div className="row pl-head">
        <h2 className="h2">Лента просмотров</h2>
        <label className="row" style={{ gap: 8 }}>
          <span className="muted">Тайтл</span>
          <select className="field pl-select" value={animeId ?? ''} onChange={(e) => setAnime(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Все тайтлы</option>
            {animeId && !titles.some((t) => t.animeId === animeId) ? <option value={animeId}>Выбранный тайтл</option> : null}
            {titles.map((t) => <option key={t.animeId} value={t.animeId}>{t.title}</option>)}
          </select>
        </label>
      </div>
      {state === 'error' ? <ErrorBox text="Не удалось загрузить историю" retry={() => load(null, true)} /> : null}
      {state === 'loading' ? <Skeleton h={200} r={12} /> : null}
      {state !== 'loading' && state !== 'error' && !items.length ? (
        <div className="empty dashed">{animeId ? 'По этому тайтлу записей нет.' : 'История пуста. Отмечай серии кнопкой «+1 серия» — они появятся здесь.'} Записи, импортированные из других сервисов, в ленту не попадают: даты не выдумываются.</div>
      ) : null}
      {groups.map((g) => (
        <section key={g.day} className="col" style={{ gap: 8 }}>
          <h3 className="pl-day">{dayLabel(g.day)}</h3>
          <div className="col" style={{ gap: 6 }}>
            {g.items.map((it) => (
              <div key={it.id} className="card row pl-item">
                <Poster src={it.poster} alt="" style={{ width: 40, height: 56, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                <div className="grow col" style={{ gap: 2, minWidth: 0 }}>
                  {it.url ? <Link className="ellipsis pl-title" to={'/anime/' + it.url}>{it.title}</Link> : <span className="ellipsis muted">Тайтл удалён из трекера</span>}
                  <span className="muted" style={{ fontSize: 14 }}>{it.episode}-я серия{it.minutes ? ` · ${it.minutes} мин` : ''}</span>
                </div>
                {it.fillerSkipped ? <span className="chip pl-filler">Филлер пропущен</span> : null}
                <span className="muted" style={{ fontSize: 14 }}>{new Date((it.at + 18000) * 1000).toISOString().slice(11, 16)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
      {cursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} disabled={state === 'more'} onClick={() => load(cursor, false)}>{state === 'more' ? 'Загружаю…' : 'Показать ещё'}</button> : null}
    </section>
  );
}
