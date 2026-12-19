import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Entry } from '../../shared/types';
import type { CatchUp } from '../../shared/trackerPlan';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { fmtDate, plural } from '../lib/format';
import { watchLink } from '../lib/watchLink';
import './plan.css';

type Card = { animeId: number; title: string; url: string; poster: string | null; status: string; episode: number; total: number | null; aired: number | null; updatedAt: number };
type Watching = Card & { left: number; nextAt: number | null; forecastAt: number | null; catchUp: CatchUp | null };
type PlanResp = { now: number; pace: { episodes: number; days: number; perDay: number }; watching: Watching[]; stale: Card[] };
type QItem = { animeId: number; title: string; url: string; poster: string | null; status: string; episode: number; total: number | null; left: number; minutes: number; doneAt: number | null };
type Queue = { items: QItem[]; episodes: number; minutes: number; pace: number; doneAt: number | null };

const hours = (m: number) => (m < 60 ? `${m} мин` : `${Math.round(m / 6) / 10} ч`.replace('.', ','));
const per = (n: number) => (n >= 1 ? `${Math.round(n * 10) / 10}`.replace('.', ',') + ' ' + plural(Math.round(n), 'серия', 'серии', 'серий') + ' в день' : `${Math.round(n * 70) / 10}`.replace('.', ',') + ' в неделю');

/** План просмотра: темп и прогнозы, «догнать онгоинг», очередь марафона, заброшенные тайтлы. */
export default function Plan() {
  const plan = useLoad(() => api.get<PlanResp>('/api/tracker/plan'), []);
  const p = plan.data;
  return (
    <main className="wrap plan" style={{ paddingBottom: 64 }}>
      <PageHead title="План просмотра" side={<Link to="/settings#s-tracker" className="btn ghost sm"><I.gear size={15} />Настройки трекера</Link>} />
      {plan.error ? <ErrorBox text={plan.error} retry={plan.reload} /> : null}
      {p ? (
        <section className="plan-pace card pad">
          <span className="plan-pace-ico"><I.chart size={20} /></span>
          <div className="col" style={{ gap: 2 }}>
            <b>{p.pace.episodes ? `${p.pace.episodes} ${plural(p.pace.episodes, 'серия', 'серии', 'серий')} за ${p.pace.days} дней` : 'Темп пока не посчитать'}</b>
            <span className="muted">{p.pace.episodes ? `Твой темп — около ${per(p.pace.perDay)}. По нему считаем прогнозы ниже.` : 'Отмечай серии через «+1» — и здесь появятся прогнозы, когда досмотришь.'}</span>
          </div>
        </section>
      ) : plan.loading ? <Skeleton h={76} /> : null}

      {p && p.stale.length ? <Stale items={p.stale} onChange={plan.reload} /> : null}

      <section className="col" style={{ gap: 12 }}>
        <h2 className="h2">Смотрю сейчас</h2>
        {p && !p.watching.length ? <p className="muted">В «Смотрю» пусто. <Link to="/catalog">Найди, что посмотреть</Link>.</p> : null}
        <div className="plan-list">
          {p?.watching.map((w) => <WatchRow key={w.animeId} w={w} />)}
        </div>
      </section>

      <Marathon />
    </main>
  );
}

function WatchRow({ w }: { w: Watching }) {
  const total = w.total || w.aired || 0;
  const line = w.catchUp
    ? <>Отстаёшь на <b>{w.catchUp.behind}</b> {plural(w.catchUp.behind, 'серию', 'серии', 'серий')}. Чтобы догнать к финалу (~{fmtDate(w.catchUp.finaleAt)}), смотри <b>{w.catchUp.perDay > 1 || w.catchUp.days <= 7 ? `${w.catchUp.perDay} в день` : `${w.catchUp.perWeek} в неделю`}</b></>
    : w.nextAt ? <>Ты в курсе событий. Следующая серия — {fmtDate(w.nextAt)}</>
    : w.forecastAt && w.left ? <>Осталось {w.left} {plural(w.left, 'серия', 'серии', 'серий')} · при твоём темпе досмотришь к <b>{fmtDate(w.forecastAt)}</b></>
    : w.left ? <>Осталось {w.left} {plural(w.left, 'серия', 'серии', 'серий')}</> : <>Все вышедшие серии отмечены</>;
  return (
    <article className={'plan-row' + (w.catchUp ? ' behind' : '')}>
      <Link to={'/anime/' + w.url} tabIndex={-1} aria-hidden="true"><Poster src={w.poster} alt="" className="plan-poster" /></Link>
      <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
        <Link to={'/anime/' + w.url} className="plan-title ellipsis">{w.title}</Link>
        <span className="muted plan-ep">{w.episode} из {total || '?'}{w.aired && w.total && w.aired < w.total ? ` · вышло ${w.aired}` : ''}</span>
        {total ? <span className="plan-bar" aria-hidden="true"><i style={{ width: Math.min(100, (w.episode / total) * 100) + '%' }} />{w.aired && w.total && w.aired < w.total ? <s style={{ width: Math.min(100, (w.aired / w.total) * 100) + '%' }} /> : null}</span> : null}
        <span className="plan-line">{line}</span>
      </div>
      <Link to={watchLink(w.url)} className="btn ghost sm plan-go"><I.play size={13} />Смотреть</Link>
    </article>
  );
}

function Stale({ items, onChange }: { items: Card[]; onChange: () => void }) {
  const toast = useToast();
  const act = async (c: Card, kind: 'paused' | 'dropped' | 'hide') => {
    try {
      if (kind === 'hide') await api.post('/api/dismissed', { kind: 'stale', animeId: c.animeId, title: c.title, poster: c.poster });
      else await api.put('/api/entries/' + c.animeId, { status: kind });
      toast(kind === 'hide' ? 'Не будем напоминать два месяца' : kind === 'paused' ? `«${c.title}» отложено` : `«${c.title}» брошено`);
      onChange();
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const days = (t: number) => Math.floor((Date.now() / 1000 - t) / 86400);
  return (
    <section className="col" style={{ gap: 12 }}>
      <h2 className="h2">Давно не заглядывал</h2>
      <p className="muted" style={{ margin: 0 }}>Эти тайтлы больше трёх недель без новых серий. Продолжишь или убрать из активных?</p>
      <div className="plan-list">
        {items.map((c) => (
          <article key={c.animeId} className="plan-row">
            <Link to={'/anime/' + c.url} tabIndex={-1} aria-hidden="true"><Poster src={c.poster} alt="" className="plan-poster" /></Link>
            <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
              <Link to={'/anime/' + c.url} className="plan-title ellipsis">{c.title}</Link>
              <span className="muted plan-ep">{c.status === 'paused' ? 'Отложено' : 'Смотрю'} · остановился на {c.episode}-й · {days(c.updatedAt)} {plural(days(c.updatedAt), 'день', 'дня', 'дней')} назад</span>
              <div className="row plan-acts">
                <Link to={watchLink(c.url)} className="btn primary sm"><I.play size={13} />Продолжить</Link>
                {c.status !== 'paused' ? <button className="btn ghost sm" onClick={() => act(c, 'paused')}>Отложить</button> : null}
                <button className="btn ghost sm" onClick={() => act(c, 'dropped')}>Бросить</button>
                <button className="btn ghost sm" onClick={() => act(c, 'hide')}>Не напоминать</button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function Marathon() {
  const q = useLoad(() => api.get<Queue>('/api/queue'), []);
  const entries = useLoad(() => api.get<{ items: Entry[] }>('/api/entries'), []);
  const [pick, setPick] = useState('');
  const toast = useToast();
  const run = async (f: () => Promise<Queue>) => { try { q.setData(await f()); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } };
  const inQueue = new Set(q.data?.items.map((i) => i.animeId));
  const options = useMemo(() => (entries.data?.items ?? []).filter((e) => ['planned', 'watching', 'paused'].includes(e.status) && !inQueue.has(e.animeId)).sort((a, b) => a.title.localeCompare(b.title, 'ru')), [entries.data, q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (i: number, d: -1 | 1) => {
    const ids = q.data!.items.map((x) => x.animeId);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    void run(() => api.put<Queue>('/api/queue', { ids }));
  };
  const data = q.data;
  return (
    <section className="col" style={{ gap: 12 }}>
      <h2 className="h2">Марафон</h2>
      <p className="muted" style={{ margin: 0 }}>Очередь тайтлов на ближайшее время: по порядку, с общим временем и датой, когда закончишь при своём темпе.</p>
      {data && data.items.length ? (
        <div className="plan-sum card pad">
          <span><b>{data.items.length}</b> {plural(data.items.length, 'тайтл', 'тайтла', 'тайтлов')}</span>
          <span><b>{data.episodes}</b> {plural(data.episodes, 'серия', 'серии', 'серий')}</span>
          <span><b>{hours(data.minutes)}</b></span>
          <span>{data.doneAt ? <>финиш ~<b>{fmtDate(data.doneAt)}</b></> : 'отметь пару серий — посчитаем финиш'}</span>
        </div>
      ) : null}
      <ol className="plan-queue">
        {data?.items.map((it, i) => (
          <li key={it.animeId} className="plan-q">
            <span className="plan-q-n">{i + 1}</span>
            <Poster src={it.poster} alt="" className="plan-poster sm" />
            <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
              <Link to={'/anime/' + it.url} className="plan-title ellipsis">{it.title}</Link>
              <span className="muted plan-ep">{it.left ? `${it.left} ${plural(it.left, 'серия', 'серии', 'серий')} · ${hours(it.minutes)}` : 'всё вышедшее отмечено'}{it.doneAt ? ` · к ${fmtDate(it.doneAt)}` : ''}</span>
            </div>
            <div className="row" style={{ gap: 4 }}>
              <button className="icon-btn sm ghost" disabled={i === 0} aria-label="Выше" onClick={() => move(i, -1)}><I.up size={15} /></button>
              <button className="icon-btn sm ghost" disabled={i === data.items.length - 1} aria-label="Ниже" onClick={() => move(i, 1)}><I.down size={15} /></button>
              <button className="icon-btn sm ghost" aria-label={`Убрать «${it.title}» из марафона`} onClick={() => run(() => api.del<Queue>('/api/queue/' + it.animeId))}><I.x size={14} /></button>
            </div>
          </li>
        ))}
      </ol>
      {data && !data.items.length ? <p className="muted" style={{ margin: 0 }}>Очередь пуста — добавь тайтлы из «В планах» или «Смотрю».</p> : null}
      <form className="row plan-add" onSubmit={(e) => { e.preventDefault(); if (pick) void run(() => api.post<Queue>('/api/queue/' + pick)).then(() => setPick('')); }}>
        <select className="field grow" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Тайтл для марафона">
          <option value="">{options.length ? 'Выбери тайтл из своего списка…' : 'Нет тайтлов в «В планах», «Смотрю» или «Отложено»'}</option>
          {options.map((e) => <option key={e.animeId} value={e.animeId}>{e.title}</option>)}
        </select>
        <button className="btn primary" disabled={!pick}><I.plus size={15} />В марафон</button>
      </form>
    </section>
  );
}
