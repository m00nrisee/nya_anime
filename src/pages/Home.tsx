import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Entry, Guide, ScheduleItem, Top100Item } from '../../shared/types';
import { yummyLink } from '../../shared/types';
import { ArcBar, arcLine } from '../components/ArcBar';
import { Ambient, ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { epState, fullPoster, TONE, type SchedMap } from '../lib/entry';
import { PersonalHome } from '../components/PersonalHome';
import { readStrictSpoilers } from '../lib/spoilerSettings';
import { countdown, dayIndex, hhmm, plural } from '../lib/format';

type Sched = { now: number; items: (ScheduleItem & { mine: { status: string; episode: number } | null })[] };

export default function Home() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="page" />;
  return user ? <MyHome /> : <GuestHome />;
}

/** Заголовок блока, как у AniLiberty: название со стрелкой и тихая подпись. */
export function SecHead({ title, to, sub, side }: { title: string; to?: string; sub?: string; side?: ReactNode }) {
  return (
    <div className="sec-head">
      <div className="grow">
        <h2 className="h2">{to ? <Link to={to}>{title}<I.right size={20} /></Link> : title}</h2>
        {sub ? <p>{sub}</p> : null}
      </div>
      {side}
    </div>
  );
}

function MyHome() {
  const toast = useToast();
  const entries = useLoad(() => api.get<{ items: Entry[] }>('/api/entries?status=watching'), []);
  const planned = useLoad(() => api.get<{ items: Entry[] }>('/api/entries?status=planned'), []);
  const sched = useLoad(() => api.get<Sched>('/api/schedule'), []);

  const nowSec = sched.data?.now ?? Math.floor(Date.now() / 1000);
  const smap: SchedMap = useMemo(() => {
    const m: SchedMap = {};
    for (const s of sched.data?.items || []) if (!m[s.id]) m[s.id] = { next: s.next, episode: s.episode };
    return m;
  }, [sched.data]);

  // Первым всегда идёт то, что смотрел последним
  const list = useMemo(() => [...(entries.data?.items || [])].sort((a, b) => b.updatedAt - a.updatedAt), [entries.data]);

  const plus = async (e: Entry) => {
    try {
      const r = await api.post<{ entry: Entry }>(`/api/entries/${e.animeId}/plus`);
      entries.setData((d) => d && { items: d.items.map((x) => (x.animeId === e.animeId ? r.entry : x)).filter((x) => x.status === 'watching') });
      toast(r.entry.status === 'completed' ? `«${e.title}» просмотрено целиком` : `${r.entry.episode}-я серия отмечена`);
    } catch (err: any) {
      toast(err.message);
    }
  };

  return (
    <div className="page">
      <Ambient src={list[0] ? fullPoster(list[0].poster) : null} />
      <main className="wrap col" style={{ gap: 48, paddingTop: 20, paddingBottom: 64 }}>
        {entries.error ? <ErrorBox text={entries.error} retry={entries.reload} /> : null}
        {entries.loading && !entries.data ? <Skeleton h={480} r={26} /> : null}
        {entries.data && !list.length ? (
          <div className="grain grain-fill" style={{ borderRadius: 26, padding: '56px 48px' }}>
            <div className="col" style={{ gap: 14, maxWidth: 620 }}>
              <h1 className="h1">Сейчас ничего не смотришь</h1>
              <p style={{ margin: 0, fontSize: 18, color: '#fff' }}>Выбери что-нибудь в Топ-100 или в каталоге и нажми «Смотрю». Здесь появится, где ты остановился.</p>
              <div className="row" style={{ marginTop: 8 }}>
                <Link className="btn primary" to="/top100">Открыть Топ-100</Link>
                <Link className="btn ghost" to="/catalog">Каталог</Link>
              </div>
            </div>
          </div>
        ) : null}
        {list.length ? <Slider items={list.slice(0, 5)} smap={smap} nowSec={nowSec} onPlus={plus} /> : null}

        {list.length > 1 ? (
          <section className="col" style={{ gap: 18 }}>
            <SecHead title="Продолжить просмотр" to="/tracker" sub="Всё, что ты сейчас смотришь, с номером следующей серии" />
            <div className="grid6">
              {list.slice(1, 7).map((e) => <EpCard key={e.animeId} e={e} smap={smap} nowSec={nowSec} onPlus={() => plus(e)} />)}
            </div>
          </section>
        ) : null}

        <DaySchedule sched={sched.data} error={sched.error} reload={sched.reload} mineFirst />

        <section className="col" style={{ gap: 18 }}>
          <SecHead title="Из планов" to="/tracker?tab=planned" sub="Отложенное на потом: можно начинать в любой момент" />
          {planned.data && !planned.data.items.length ? <div className="empty dashed" style={{ padding: 28, fontSize: 15 }}>Планов пока нет. Добавляй из топов и отчётов кнопкой «В планы».</div> : null}
          <div className="grid6">
            {(planned.data?.items || []).slice(0, 6).map((e) => (
              <Link key={e.animeId} to={'/anime/' + e.url} className="col lift" style={{ gap: 10, borderRadius: 16 }}>
                <span className="pz" style={{ borderRadius: 16, boxShadow: '0 12px 30px #00000059' }}><Poster src={e.poster} alt={'Постер «' + e.title + '»'} /></span>
                <span className="clamp2" style={{ fontWeight: 700, fontSize: 15, padding: '0 4px 8px' }}>{e.title}</span>
              </Link>
            ))}
          </div>
        </section>

        <TopRow />
        <PersonalHome />
      </main>
    </div>
  );
}

/** Большой слайдер: первым — последний просмотренный тайтл. */
function Slider({ items, smap, nowSec, onPlus }: { items: Entry[]; smap: SchedMap; nowSec: number; onPlus: (e: Entry) => void }) {
  const [i, setI] = useState(0);
  const [guide, setGuide] = useState<Guide | null>(null);
  const e = items[Math.min(i, items.length - 1)];
  useEffect(() => {
    setGuide(null);
    if (!e || (e.episodesTotal || 0) < 24) return;
    api.get<{ guide: Guide }>(`/api/anime/${e.animeId}/guide`).then((r) => setGuide(r.guide)).catch(() => {});
  }, [e?.animeId]);
  if (!e) return null;
  const total = e.episodesTotal || e.episodesAired || 0;
  const state = epState(e, smap, nowSec);
  const line = arcLine(guide, e.episode, readStrictSpoilers());
  const go = (d: number) => setI((x) => (x + d + items.length) % items.length);
  return (
    <section className="slider grain grain-fill" aria-roledescription="слайдер" aria-label="Что ты смотришь">
      <Poster src={fullPoster(e.poster)} alt="" className="art" />
      <div className="shade" />
      <div className="col" style={{ gap: 16, minWidth: 0 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="chip white">{i === 0 ? 'Смотрел последним' : 'Смотришь'}</span>
          <span className="chip" style={TONE[state.tone]}>{state.text}</span>
        </div>
        <Link to={'/anime/' + e.url} className="clamp2" style={{ fontSize: 48, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.05 }}>{e.title}</Link>
        <div style={{ fontSize: 16, color: 'var(--text-2)' }}>
          {[e.kind, e.year, total ? `${total} ${plural(total, 'серия', 'серии', 'серий')}` : null, ...e.genres.slice(0, 3)].filter(Boolean).join(' · ')}
        </div>
        <div className="row" style={{ gap: 14, maxWidth: 560 }}>
          <span style={{ fontWeight: 700, fontSize: 17, whiteSpace: 'nowrap' }}>{e.episode} / {total || '?'}</span>
          {guide?.arcs.length ? (
            <ArcBar guide={guide} episode={e.episode} />
          ) : (
            <div className="bar grow" style={{ height: 10, borderRadius: 5 }}><i style={{ width: total ? `${(e.episode / total) * 100}%` : 0 }} /></div>
          )}
        </div>
        {line ? <div style={{ fontSize: 15, color: 'var(--text-2)' }}>{line}</div> : null}
        <div className="row" style={{ gap: 10, marginTop: 6 }}>
          <a className="btn primary" href={yummyLink(e.url)} target="_blank" rel="noreferrer" style={{ height: 52 }}>
            <I.play />Смотреть на Yummy Anime
          </a>
          <button className="btn" onClick={() => onPlus(e)} style={{ height: 52, background: '#ffffff26', backdropFilter: 'blur(10px)' }}>+1 серия</button>
        </div>
      </div>
      {e.poster ? (
        <Link to={'/anime/' + e.url} className="slider-poster pz" aria-label={'Открыть «' + e.title + '»'}>
          <Poster src={e.poster} alt={'Постер «' + e.title + '»'} />
        </Link>
      ) : <span />}
      {items.length > 1 ? (
        <div className="slider-nav">
          <div className="slider-dots">
            {items.map((x, k) => <button key={x.animeId} aria-label={'Слайд ' + (k + 1) + ': ' + x.title} aria-current={k === i} onClick={() => setI(k)} />)}
          </div>
          <button className="icon-btn" aria-label="Предыдущий" onClick={() => go(-1)}><I.left size={18} /></button>
          <button className="icon-btn" aria-label="Следующий" onClick={() => go(1)}><I.right size={18} /></button>
        </div>
      ) : null}
    </section>
  );
}

/** Карточка ряда «Продолжить»: постер, номер серии, кнопка «Смотреть». */
function EpCard({ e, smap, nowSec, onPlus }: { e: Entry; smap: SchedMap; nowSec: number; onPlus: () => void }) {
  const total = e.episodesTotal || e.episodesAired || 0;
  const aired = e.episodesAired ?? e.episodesTotal ?? 0;
  const ready = aired > e.episode;
  const s = smap[e.animeId];
  const label = ready
    ? `${e.episode + 1}-я серия${total ? ' из ' + total : ''}`
    : s ? `Ждём ${s.episode}-ю · ${countdown(s.next - nowSec)}` : 'Ждём новые серии';
  return (
    <article className="ep-card">
      <Link to={'/anime/' + e.url} className="pz" style={{ position: 'relative', borderRadius: 16, display: 'block', boxShadow: '0 12px 30px #00000059' }}>
        <Poster src={e.poster} alt={'Постер «' + e.title + '»'} />
        {total ? (
          <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 5, background: '#00000080' }}>
            <span style={{ display: 'block', height: '100%', width: `${Math.min(100, (e.episode / total) * 100)}%`, background: 'var(--accent)' }} />
          </span>
        ) : null}
      </Link>
      <span className={'ep' + (ready ? '' : ' wait')}>{label}</span>
      <Link to={'/anime/' + e.url} className="clamp2" style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.3 }}>{e.title}</Link>
      <div className="row" style={{ gap: 6, marginTop: 'auto' }}>
        <a className="btn primary xs grow" href={yummyLink(e.url)} target="_blank" rel="noreferrer" style={{ boxShadow: 'none' }} aria-label={'Смотреть «' + e.title + '» на Yummy Anime'}><I.play size={12} />Смотреть</a>
        <button className="btn xs" onClick={onPlus} aria-label={'Плюс одна серия: ' + e.title}>+1</button>
      </div>
    </article>
  );
}

/** Расписание на ближайшие дни с вкладками, как «Расписание релизов» у AniLiberty. */
function DaySchedule({ sched, error, reload, mineFirst }: { sched: Sched | null; error: string | null; reload: () => void; mineFirst?: boolean }) {
  const [tab, setTab] = useState(0);
  const nowSec = sched?.now ?? Math.floor(Date.now() / 1000);
  const today = dayIndex(nowSec);
  const LABELS = ['Сегодня', 'Завтра', 'Послезавтра'];
  const byDay = LABELS.map((_, k) => {
    const l = (sched?.items || []).filter((s) => dayIndex(s.next) === today + k);
    return mineFirst ? [...l].sort((a, b) => Number(!!b.mine) - Number(!!a.mine)) : l;
  });
  const list = byDay[tab];
  return (
    <section className="col" style={{ gap: 18 }}>
      <SecHead
        title="Расписание серий"
        to="/calendar"
        sub={mineFirst ? "Время ташкентское. Твои тайтлы идут первыми" : "Время ташкентское, UTC+5"}
        side={
          <div className="seg" role="tablist" aria-label="День">
            {LABELS.map((l, k) => (
              <button key={l} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ height: 36, fontSize: 14 }}>
                {l}<span style={{ opacity: 0.6 }}>{byDay[k].length}</span>
              </button>
            ))}
          </div>
        }
      />
      {error ? <ErrorBox text={error} retry={reload} /> : null}
      {!sched && !error ? <div className="grid6">{Array.from({ length: 6 }, (_, k) => <Skeleton key={k} h={300} r={16} />)}</div> : null}
      {sched && !list.length ? <div className="empty dashed" style={{ padding: 28, fontSize: 15 }}>В этот день новых серий нет.</div> : null}
      <div className="grid6">
        {list.slice(0, 12).map((s) => (
          <Link key={s.id + ':' + s.episode} to={'/anime/' + s.url} className="ep-card lift" style={{ borderRadius: 16 }}>
            <span className="pz" style={{ position: 'relative', borderRadius: 16, display: 'block', boxShadow: '0 12px 30px #00000059' }}>
              <Poster src={s.poster} alt={'Постер «' + s.title + '»'} />
              <span className="chip badge">{hhmm(s.next)}</span>
              {s.mine && s.mine.status !== 'dropped' ? <span className="chip red" style={{ position: 'absolute', left: 10, top: 10, height: 28, fontSize: 13 }}>Твоё</span> : null}
            </span>
            <span className={'ep' + (s.next <= nowSec ? '' : ' wait')}>
              {s.next <= nowSec ? `${s.episode}-я вышла` : `Ждём ${s.episode}-ю${s.total ? ' из ' + s.total : ''}`}
            </span>
            <span className="clamp2" style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.3, marginBottom: 8 }}>{s.title}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function TopRow() {
  const top = useLoad(() => api.get<{ items: Top100Item[] }>('/api/top100'), []);
  return (
    <section className="col" style={{ gap: 18 }}>
      <SecHead title="Топ-100" to="/top100" sub="Лучшее по оценкам MyAnimeList, с пометкой, затягивает ли с первых серий" />
      {top.error ? <ErrorBox text={top.error} retry={top.reload} /> : null}
      <div className="grid6">
        {(top.data?.items || Array(6).fill(null)).slice(0, 6).map((t, i) =>
          t ? (
            <Link key={t.id} to={'/anime/' + t.url} className="col lift" style={{ gap: 10, borderRadius: 16 }}>
              <span className="pz" style={{ borderRadius: 16, position: 'relative', display: 'block', boxShadow: '0 12px 30px #00000059' }}>
                <Poster src={t.poster} alt={'Постер «' + t.title + '»'} />
                <span className="chip white" style={{ position: 'absolute', left: 10, top: 10, height: 28, fontSize: 13 }}>#{t.rank}</span>
                {t.mal ? <span className="chip badge"><I.star size={13} style={{ color: 'var(--yellow)' }} />{t.mal.toFixed(2)}</span> : null}
              </span>
              <span style={{ padding: '0 4px 8px' }}>
                <span className="clamp2" style={{ fontWeight: 700, fontSize: 15 }}>{t.title}</span>
                <span style={{ fontSize: 13, color: 'var(--muted)' }}>{[t.type, t.year].filter(Boolean).join(' · ')}</span>
              </span>
            </Link>
          ) : <Skeleton key={i} h={300} r={16} />,
        )}
      </div>
    </section>
  );
}

function GuestHome() {
  const top = useLoad(() => api.get<{ items: Top100Item[] }>('/api/top100'), []);
  const sched = useLoad(() => api.get<Sched>('/api/schedule'), []);
  const first = top.data?.items[0];
  return (
    <div className="page">
      <Ambient src={first ? fullPoster(first.poster) : null} />
      <main className="wrap col" style={{ gap: 48, paddingTop: 20, paddingBottom: 64 }}>
        <section className="slider grain grain-fill" style={{ gridTemplateColumns: 'minmax(0, 1fr) 300px' }}>
          {first ? <Poster src={fullPoster(first.poster)} alt="" className="art" /> : null}
          <div className="shade" />
          <div className="col" style={{ gap: 18, maxWidth: 680 }}>
            <h1 className="h1" style={{ fontSize: 56 }}>Где ты остановился и что смотреть дальше</h1>
            <p style={{ fontSize: 19, color: 'var(--text-2)', margin: 0, maxWidth: 600 }}>
              Трекер серий, личные топы под твой вкус, гайды по длинным тайтлам и расписание выхода. Смотришь на Yummy Anime, а здесь всё помнится.
            </p>
            <div className="row" style={{ marginTop: 6 }}>
              <Link className="btn primary lg" to="/register">Создать аккаунт</Link>
              <Link className="btn lg" to="/top100" style={{ background: '#ffffff26', backdropFilter: 'blur(10px)' }}>Смотреть Топ-100</Link>
            </div>
          </div>
          {first ? (
            <Link to={'/anime/' + first.url} className="slider-poster pz" aria-label={'Открыть «' + first.title + '»'}>
              <Poster src={first.poster} alt={'Постер «' + first.title + '»'} />
            </Link>
          ) : <span />}
        </section>
        <DaySchedule sched={sched.data} error={sched.error} reload={sched.reload} />
        <TopRow />
      </main>
    </div>
  );
}
