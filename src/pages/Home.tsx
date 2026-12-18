import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Entry, Guide, ScheduleItem, Top100Item } from '../../shared/types';
import { yummyLink } from '../../shared/types';
import { ArcBar, arcLine } from '../components/ArcBar';
import { ErrorBox, glowStyle, I, Poster, Skeleton, StatusChip, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { epState, TONE, type SchedMap } from '../lib/entry';
import { PersonalHome } from '../components/PersonalHome';
import { readStrictSpoilers } from '../lib/spoilerSettings';
import { countdown, hhmm } from '../lib/format';

type Sched = { now: number; items: (ScheduleItem & { mine: { status: string; episode: number } | null })[] };

export default function Home() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="page" />;
  return user ? <MyHome /> : <GuestHome />;
}

function MyHome() {
  const toast = useToast();
  const entries = useLoad(() => api.get<{ items: Entry[] }>('/api/entries?status=watching'), []);
  const planned = useLoad(() => api.get<{ items: Entry[] }>('/api/entries?status=planned'), []);
  const sched = useLoad(() => api.get<Sched>('/api/schedule'), []);
  const top = useLoad(() => api.get<{ items: Top100Item[] }>('/api/top100'), []);
  const [guide, setGuide] = useState<Guide | null>(null);

  const nowSec = sched.data?.now ?? Math.floor(Date.now() / 1000);
  const smap: SchedMap = useMemo(() => {
    const m: SchedMap = {};
    for (const s of sched.data?.items || []) if (!m[s.id]) m[s.id] = { next: s.next, episode: s.episode };
    return m;
  }, [sched.data]);

  // Последние просмотренные — первыми
  const list = useMemo(() => [...(entries.data?.items || [])].sort((a, b) => b.updatedAt - a.updatedAt), [entries.data]);
  const hero = list[0];

  useEffect(() => {
    setGuide(null);
    if (!hero || (hero.episodesTotal || 0) < 24) return;
    api.get<{ guide: Guide }>(`/api/anime/${hero.animeId}/guide`).then((r) => setGuide(r.guide)).catch(() => {});
  }, [hero?.animeId]);

  const plus = async (e: Entry) => {
    try {
      const r = await api.post<{ entry: Entry }>(`/api/entries/${e.animeId}/plus`);
      entries.setData((d) => d && { items: d.items.map((x) => (x.animeId === e.animeId ? { ...r.entry, updatedAt: Math.floor(Date.now() / 1000) } : x)).filter((x) => x.status === 'watching') });
      toast(r.entry.status === 'completed' ? `«${e.title}» просмотрено целиком` : `${r.entry.episode}-я серия отмечена`);
    } catch (err: any) {
      toast(err.message);
    }
  };

  const mine = (sched.data?.items || []).filter((s) => s.mine && s.mine.status !== 'dropped' && s.next > nowSec - 3600).slice(0, 5);
  const week = (sched.data?.items || []).filter((s) => s.next > nowSec).slice(0, 6);

  return (
    <div className="page">
      <main className="wrap home">
        {entries.error ? <ErrorBox text={entries.error} retry={entries.reload} /> : null}
        {entries.loading && !entries.data ? <Skeleton h={380} r={14} /> : null}
        {entries.data && !hero ? (
          <section className="glow feature" style={{ ...glowStyle(7), gridTemplateColumns: 'minmax(0,1fr)', minHeight: 300, alignContent: 'center' }}>
            <div className="col" style={{ gap: 14, maxWidth: 640 }}>
              <h1 className="feature-title">Сейчас ничего не смотришь</h1>
              <p style={{ margin: 0, fontSize: 16, color: 'var(--text-2)' }}>Выбери тайтл в Топ-100 или в каталоге и нажми «Смотрю». Здесь будет крупно то, на чём ты остановился.</p>
              <div className="row"><Link className="btn primary lg" to="/top100">Открыть Топ-100</Link><Link className="btn lg" to="/catalog">Каталог</Link></div>
            </div>
          </section>
        ) : null}
        {hero ? <Feature e={hero} guide={guide} state={epState(hero, smap, nowSec)} onPlus={() => plus(hero)} soon={mine} nowSec={nowSec} others={list.length - 1 < 3 ? list.slice(1) : []} smap={smap} /> : null}

        {list.length - 1 >= 3 ? (
          <section className="shelf">
            <div className="shelf-head"><h2>Недавно смотрел</h2><span className="sub">ещё {list.length - 1} в «Смотрю»</span><Link className="link" to="/tracker">Весь трекер</Link></div>
            <div className="grid6">
              {list.slice(1, 7).map((e) => <ContinueCard key={e.animeId} e={e} state={epState(e, smap, nowSec)} onPlus={() => plus(e)} />)}
            </div>
          </section>
        ) : null}

        <section className="shelf">
          <div className="shelf-head"><h2>Новые серии на неделе</h2><span className="sub">по Ташкенту</span><Link className="link" to="/calendar">Календарь</Link></div>
          {sched.error ? <ErrorBox text={sched.error} retry={sched.reload} /> : null}
          <div className="grid6">
            {sched.loading && !sched.data ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={300} r={8} />) : null}
            {week.map((s) => (
              <Link key={s.id + ':' + s.episode} to={'/anime/' + s.url} className="tile">
                <span className="tile-case">
                  <Poster src={s.poster} alt={'Постер «' + s.title + '»'} />
                  <span className="tile-tl tag-dark">{dayTime(s.next, nowSec)}</span>
                  {s.mine ? <span className="tile-tr"><StatusChip status={s.mine.status as any} /></span> : null}
                </span>
                <span className="tile-title clamp2">{s.title}</span>
                <span className="tile-meta">{s.episode}-я серия{s.total ? ' из ' + s.total : ''}</span>
              </Link>
            ))}
          </div>
        </section>

        <PersonalHome />

        <TopShelf top={top} />

        {planned.data?.items.length ? (
          <section className="shelf">
            <div className="shelf-head"><h2>Из планов</h2><span className="sub">{planned.data.items.length} в «В планах»</span><Link className="link" to="/tracker?tab=planned">Все планы</Link></div>
            <div className="grid6">
              {planned.data.items.slice(0, 6).map((e) => (
                <Link key={e.animeId} to={'/anime/' + e.url} className="tile">
                  <span className="tile-case"><Poster src={e.poster} alt={'Постер «' + e.title + '»'} /></span>
                  <span className="tile-title clamp2">{e.title}</span>
                  <span className="tile-meta">{[e.kind, e.episodesTotal ? e.episodesTotal + ' эп.' : null].filter(Boolean).join(' · ')}</span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}

const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
/** «сегодня 14:25» / «пт 18:30» по Ташкенту. */
function dayTime(t: number, now: number) {
  const d = (x: number) => Math.floor((x + 5 * 3600) / 86400);
  const diff = d(t) - d(now);
  const day = diff === 0 ? 'сегодня' : diff === 1 ? 'завтра' : WD[new Date((t + 5 * 3600) * 1000).getUTCDay()];
  return `${day} ${hhmm(t)}`;
}

function nextLabel(e: Entry) {
  const aired = e.episodesAired ?? e.episodesTotal ?? 0;
  return aired - e.episode >= 1 ? `Смотреть ${e.episode + 1}-ю` : 'Открыть на Yummy Anime';
}

function Feature({ e, guide, state, onPlus, soon, nowSec, others, smap }: { e: Entry; guide: Guide | null; state: ReturnType<typeof epState>; onPlus: () => void; soon: Sched['items']; nowSec: number; others: Entry[]; smap: SchedMap }) {
  const total = e.episodesTotal || e.episodesAired || 0;
  const line = arcLine(guide, e.episode, readStrictSpoilers());
  return (
    <section className="glow feature" style={glowStyle(e.animeId)} aria-label="Последний тайтл">
      <Link to={'/anime/' + e.url} style={{ alignSelf: 'start' }}>
        <Poster src={e.poster} alt={'Постер «' + e.title + '»'} />
      </Link>
      <div className="col" style={{ gap: 18, minWidth: 0 }}>
        <div className="row" style={{ gap: 8 }}>
          <StatusChip status="watching" />
          <span className="sticker" style={TONE[state.tone]}>{state.text}</span>
        </div>
        <Link to={'/anime/' + e.url} className="feature-title">{e.title}</Link>
        <div className="feature-ep"><strong>{e.episode}</strong><span>из {total || '?'}<br />серий</span></div>
        {guide?.arcs.length ? (
          <ArcBar guide={guide} episode={e.episode} />
        ) : (
          <div className="bar" style={{ height: 6, borderRadius: 3 }}><i style={{ width: total ? `${(e.episode / total) * 100}%` : 0, background: 'var(--text)' }} /></div>
        )}
        {line ? <div style={{ fontSize: 14.5, color: 'var(--text-2)' }}>{line}</div> : null}
        <div className="row" style={{ gap: 8, marginTop: 'auto' }}>
          <a className="btn primary lg" href={yummyLink(e.url)} target="_blank" rel="noreferrer" title="Откроется на Yummy Anime">
            <I.play size={16} />{nextLabel(e)}
          </a>
          <button className="btn lg" onClick={onPlus}>+1 серия</button>
        </div>
      </div>
      <aside className="feature-side">
        {others.length ? (
          <>
            <h3>Тоже смотришь</h3>
            {others.map((o) => (
              <Link key={o.animeId} to={'/anime/' + o.url} className="mini">
                <Poster src={o.poster} alt={'Постер «' + o.title + '»'} />
                <span className="col" style={{ minWidth: 0, gap: 2 }}>
                  <span className="ellipsis" style={{ fontWeight: 600, fontSize: 14 }}>{o.title}</span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{o.episode} из {o.episodesTotal || o.episodesAired || '?'} · {epState(o, smap, nowSec).text.toLowerCase()}</span>
                </span>
              </Link>
            ))}
          </>
        ) : null}
        {soon.length || !others.length ? <h3 style={{ marginTop: others.length ? 12 : 0 }}>Скоро выйдут у тебя</h3> : null}
        {soon.map((s) => (
          <Link key={s.id + ':' + s.episode} to={'/anime/' + s.url} className="mini">
            <Poster src={s.poster} alt="" />
            <span className="col" style={{ minWidth: 0, gap: 2 }}>
              <span className="ellipsis" style={{ fontWeight: 600, fontSize: 14 }}>{s.title}</span>
              <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{s.episode}-я · {s.next <= nowSec ? 'вышла в ' + hhmm(s.next) : 'через ' + countdown(s.next - nowSec)}</span>
            </span>
          </Link>
        ))}
        {!soon.length && !others.length ? <p style={{ margin: 0, fontSize: 14, color: 'var(--text-2)' }}>На этой неделе новых серий у твоих тайтлов нет.</p> : null}
        <Link className="link" to={others.length ? '/tracker' : '/calendar'} style={{ marginTop: 'auto' }}>{others.length ? 'Весь трекер' : 'Календарь недели'}</Link>
      </aside>
    </section>
  );
}

function ContinueCard({ e, state, onPlus }: { e: Entry; state: ReturnType<typeof epState>; onPlus: () => void }) {
  const total = e.episodesTotal || e.episodesAired || 0;
  return (
    <article className="cont">
      <Link to={'/anime/' + e.url} className="cont-case">
        <Poster src={e.poster} alt={'Постер «' + e.title + '»'} />
        <span className="cont-ep"><StatusChip status="watching" episode={e.episode} total={total || null} /></span>
        <span className="tile-progress"><i style={{ width: total ? `${Math.min(100, (e.episode / total) * 100)}%` : 0 }} /></span>
      </Link>
      <Link to={'/anime/' + e.url} className="tile-title clamp2">{e.title}</Link>
      <span className="sticker" style={{ alignSelf: 'flex-start', ...TONE[state.tone] }}>{state.text}</span>
      <div className="cont-actions">
        <a className="btn primary sm" href={yummyLink(e.url)} target="_blank" rel="noreferrer" aria-label={nextLabel(e) + ' «' + e.title + '» на Yummy Anime'}><I.play size={13} />Смотреть</a>
        <button className="btn sm" onClick={onPlus} aria-label={'Плюс одна серия «' + e.title + '»'}>+1</button>
      </div>
    </article>
  );
}

function TopShelf({ top }: { top: ReturnType<typeof useLoad<{ items: Top100Item[] }>> }) {
  return (
    <section className="shelf">
      <div className="shelf-head"><h2>Топ-100</h2><span className="sub">личный список с заметками</span><Link className="link" to="/top100">Весь список</Link></div>
      {top.error ? <ErrorBox text={top.error} retry={top.reload} /> : null}
      <div className="grid6">
        {(top.data?.items || Array(6).fill(null)).slice(0, 6).map((t, i) =>
          t ? (
            <Link key={t.id} to={'/anime/' + t.url} className="tile">
              <span className="tile-case">
                <Poster src={t.poster} alt={'Постер «' + t.title + '»'} />
                {t.mal ? <span className="tile-tr tag-dark"><I.star size={11} style={{ color: 'var(--st-paused)' }} />{t.mal.toFixed(2)}</span> : null}
              </span>
              <span className="tile-ranked">
                <span className="rank-num">{t.rank}</span>
                <span className="col" style={{ gap: 4, minWidth: 0 }}>
                  <span className="tile-title clamp2">{t.title}</span>
                  <span className="tile-meta">{[t.type, t.year, t.genres[0]].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
            </Link>
          ) : <Skeleton key={i} h={300} r={8} />,
        )}
      </div>
    </section>
  );
}

function GuestHome() {
  const top = useLoad(() => api.get<{ items: Top100Item[] }>('/api/top100'), []);
  const sched = useLoad(() => api.get<Sched>('/api/schedule'), []);
  const nowSec = sched.data?.now ?? Math.floor(Date.now() / 1000);
  return (
    <div className="page">
      <main className="wrap home">
        <section className="glow feature" style={{ ...glowStyle(3), gridTemplateColumns: 'minmax(0, 1fr)', minHeight: 340, alignContent: 'center' }}>
          <div className="col" style={{ gap: 18, maxWidth: 720 }}>
            <h1 className="feature-title" style={{ fontSize: 52 }}>Где ты остановился и что смотреть дальше</h1>
            <p style={{ fontSize: 18, color: 'var(--text-2)', margin: 0, maxWidth: 600 }}>
              Трекер серий, личные топы под твой вкус, гайды по длинным тайтлам и календарь выхода. Смотришь на Yummy Anime, а здесь всё помнится.
            </p>
            <div className="row">
              <Link className="btn primary lg" to="/register">Создать аккаунт</Link>
              <Link className="btn lg" to="/top100">Смотреть Топ-100</Link>
            </div>
          </div>
        </section>
        <TopShelf top={top} />
        <section className="shelf">
          <div className="shelf-head"><h2>Скоро выйдут</h2><span className="sub">по Ташкенту</span><Link className="link" to="/calendar">Календарь на неделю</Link></div>
          <div className="grid6">
            {(sched.data?.items || []).filter((s) => s.next > nowSec).slice(0, 6).map((s) => (
              <Link key={s.id + ':' + s.episode} to={'/anime/' + s.url} className="tile">
                <span className="tile-case"><Poster src={s.poster} alt={'Постер «' + s.title + '»'} /><span className="tile-tl tag-dark">{dayTime(s.next, nowSec)}</span></span>
                <span className="tile-title clamp2">{s.title}</span>
                <span className="tile-meta">{s.episode}-я серия</span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
