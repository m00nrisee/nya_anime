import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { HomeBlock } from '../../shared/uiPrefs';
import { usePrefs } from '../lib/prefs';
import { Link } from 'react-router-dom';
import type { AnimeCard, Entry, Guide, ScheduleItem } from '../../shared/types';
import '../components/community.css';
import { watchLink } from '../lib/watchLink';
import { ArcBar, arcLine } from '../components/ArcBar';
import { EpTrack } from '../components/EpTrack';
import { Ambient, ErrorBox, I, Modal, Poster, Skeleton, useLoad } from '../components/ui';
import { AnnouncesRow, ChallengesBlock, CharWeekBlock, NewsBlock, ReviewsBlock, SeasonBlock } from '../components/HomeBlocks';
import { HomeEditor } from '../components/HomeEditor';
import { PCard, SecHead } from '../components/layout';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { FriendRecs } from '../components/FriendRecs';
import { epState, fullPoster, type SchedMap } from '../lib/entry';
import { PersonalHome } from '../components/PersonalHome';
import { readStrictSpoilers } from '../lib/spoilerSettings';
import { ago, compactNum, countdown, dayIndex, hhmm, plural } from '../lib/format';

type Sched = { now: number; items: (ScheduleItem & { mine: { status: string; episode: number } | null })[] };

export default function Home() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="page" />;
  return user ? <MyHome /> : <GuestHome />;
}

const Sk6 = () => <div className="grid6">{Array.from({ length: 6 }, (_, k) => <Skeleton key={k} h={320} r={14} />)}</div>;

function MyHome() {
  const entries = useLoad(() => api.get<{ items: Entry[] }>('/api/entries?status=watching'), []);
  const planned = useLoad(() => api.get<{ items: Entry[] }>('/api/entries?status=planned'), []);
  const sched = useLoad(() => api.get<Sched>('/api/schedule'), []);

  const nowSec = sched.data?.now ?? Math.floor(Date.now() / 1000);
  const smap: SchedMap = useMemo(() => {
    const m: SchedMap = {};
    for (const s of sched.data?.items || []) if (!s.aired && !m[s.id]) m[s.id] = { next: s.next, episode: s.episode };
    return m;
  }, [sched.data]);

  // Первым всегда идёт то, что смотрел последним
  const list = useMemo(() => [...(entries.data?.items || [])].sort((a, b) => b.updatedAt - a.updatedAt), [entries.data]);

  const prefs = usePrefs();
  const [tune, setTune] = useState(false);
  // Блоки главной: какие показывать и в каком порядке — выбирает сам человек (кнопка внизу или настройки)
  const blocks: Record<HomeBlock, ReactNode> = {
    continue: list.length > 1 ? (
      <section className="sec">
        <SecHead title="Продолжить просмотр" to="/tracker" count={list.length - 1} />
        <div className="grid6">
          {list.slice(1, 7).map((e) => <EpCard key={e.animeId} e={e} smap={smap} nowSec={nowSec} />)}
        </div>
      </section>
    ) : null,
    news: <NewsBlock />,
    schedule: <DaySchedule sched={sched.data} error={sched.error} reload={sched.reload} mineFirst />,
    ongoing: <OngoingRow />,
    planned: planned.data?.items.length ? (
      <section className="sec">
        <SecHead title="В планах" to="/tracker?tab=planned" count={planned.data.items.length} />
        <div className="grid6">
          {planned.data.items.slice(0, 6).map((e) => (
            <PCard key={e.animeId} to={'/anime/' + e.url} poster={e.poster} title={e.title} meta={[e.kind, e.year].filter(Boolean).join(', ')} />
          ))}
        </div>
      </section>
    ) : null,
    top: <TopRow />,
    personal: <PersonalHome />,
    friends: <><FriendRecs /><FriendsWatching /></>,
    announces: <AnnouncesRow />,
    season: <SeasonBlock />,
    charweek: <CharWeekBlock />,
    challenges: <ChallengesBlock />,
    reviews: <ReviewsBlock />,
  };

  return (
    <div className="page">
      <Ambient src={list[0] ? fullPoster(list[0].poster) : null} />
      <main className="wrap col" style={{ gap: 40, paddingTop: 20, paddingBottom: 64 }}>
        {entries.error ? <ErrorBox text={entries.error} retry={entries.reload} /> : null}
        {entries.loading && !entries.data ? <Skeleton h={380} r={20} /> : null}
        {entries.data && !list.length ? (
          <section className="slider no-poster grain grain-fill" style={{ gridTemplateColumns: 'minmax(0, 1fr)', minHeight: 220 }}>
            <div className="col">
              <h1 className="hero-title hero-head">Сейчас ничего не смотришь</h1>
              <div className="row">
                <Link className="btn primary" to="/top">Топ аниме</Link>
                <Link className="btn" to="/catalog">Каталог</Link>
              </div>
            </div>
          </section>
        ) : null}
        {list.length ? <Slider items={list.slice(0, 6)} smap={smap} nowSec={nowSec} /> : null}

        {prefs.home.map((b) => <Fragment key={b}>{blocks[b]}</Fragment>)}
        <button type="button" className="home-tune" onClick={() => setTune(true)}><I.grid size={14} />Настроить главную: добавить или убрать блоки</button>
        {tune ? (
          <Modal onClose={() => setTune(false)} label="Настроить главную" title="Настроить главную" size="md">
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Порядок меняется стрелками или перетаскиванием. Изменения видны сразу и сохраняются в аккаунте.</p>
            <HomeEditor />
            <div className="row modal-actions"><button className="btn primary" onClick={() => setTune(false)}>Готово</button></div>
          </Modal>
        ) : null}
      </main>
    </div>
  );
}

/** Большой слайдер: первым — последний просмотренный тайтл. */
function Slider({ items, smap, nowSec }: { items: Entry[]; smap: SchedMap; nowSec: number }) {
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
  const ready = state.tone !== 'wait';
  // Номер следующей серии уже на кнопке, здесь — только сколько вышло новых
  const newText = state.tone === 'news' ? state.text : '';
  const line = arcLine(guide, e.episode, readStrictSpoilers());
  const go = (d: number) => setI((x) => (x + d + items.length) % items.length);
  return (
    <section className={'slider grain grain-fill' + (e.poster ? '' : ' no-poster')} aria-roledescription="слайдер" aria-label="Что ты смотришь">
      <div className="col">
        <div className="hero-head">
          <h1 className="hero-title"><Link to={'/anime/' + e.url}>{e.title}</Link></h1>
          <div className="hero-meta">{[e.kind, e.year, ...e.genres.slice(0, 2)].filter(Boolean).join(', ')}</div>
        </div>
        <div className="hero-prog">
          {guide?.arcs.length ? <div className="row"><ArcBar guide={guide} episode={e.episode} /></div> : <EpTrack episode={e.episode} aired={e.episodesAired ?? total} total={total} />}
          <div className="hero-prog-t"><span>Просмотрено <b>{e.episode} из {total || '?'}</b></span><b>{ready ? newText : state.text}</b></div>
          {line ? <div className="hero-prog-t">{line}</div> : null}
        </div>
        <div className="row">
          <Link className="btn primary lg" to={watchLink(e.url)}><I.play size={15} />{ready ? `Смотреть ${e.episode + 1}-ю серию` : 'Смотреть'}</Link>
        </div>
        {items.length > 1 ? (
          <div className="hero-queue">
            {items.map((x, k) => (
              <button key={x.animeId} type="button" className="hero-queue-i" aria-label={'Показать «' + x.title + '»'} data-tip={x.title} aria-current={k === i} onClick={() => setI(k)}>
                <Poster src={x.poster} alt="" />
              </button>
            ))}
            <button type="button" className="icon-btn" aria-label="Предыдущий" onClick={() => go(-1)}><I.left size={16} /></button>
            <button type="button" className="icon-btn" aria-label="Следующий" onClick={() => go(1)}><I.right size={16} /></button>
          </div>
        ) : null}
      </div>
      {e.poster ? (
        <Link to={'/anime/' + e.url} className="slider-poster" aria-label={'Открыть «' + e.title + '»'}>
          <Poster src={e.poster} alt={'Постер «' + e.title + '»'} />
        </Link>
      ) : null}
    </section>
  );
}

/** Карточка «Продолжить»: номер серии, полное название и «Смотреть» (наш плеер на странице тайтла). */
function EpCard({ e, smap, nowSec }: { e: Entry; smap: SchedMap; nowSec: number }) {
  const total = e.episodesTotal || e.episodesAired || 0;
  const aired = e.episodesAired ?? e.episodesTotal ?? 0;
  const ready = aired > e.episode;
  const s = smap[e.animeId];
  const ep = ready ? `Дальше ${e.episode + 1}-я из ${total || '?'}` : s ? `${s.episode}-я через ${countdown(s.next - nowSec)}` : `Просмотрено ${e.episode}/${total || '?'}`;
  return (
    <PCard
      to={'/anime/' + e.url}
      poster={e.poster}
      title={e.title}
      ep={ep}
      hot={ready}
      track={<EpTrack small episode={e.episode} aired={aired} total={total} />}
      actions={
        <>
          <Link className="btn primary xs grow" to={watchLink(e.url)} aria-label={'Смотреть «' + e.title + '»'}><I.play size={11} />Смотреть</Link>
        </>
      }
    />
  );
}

/** Расписание с вкладками дней, как «Расписание релизов» у AniLiberty. */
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
    <section className="sec">
      <SecHead
        title="Расписание"
        to="/calendar"
        side={
          <div className="seg" role="tablist" aria-label="День">
            {LABELS.map((l, k) => (
              <button key={l} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {l}<span style={{ opacity: 0.55 }}>{byDay[k].length}</span>
              </button>
            ))}
          </div>
        }
      />
      {error ? <ErrorBox text={error} retry={reload} /> : null}
      {!sched && !error ? <Sk6 /> : null}
      {sched && !list.length ? <div className="empty">В этот день серий нет</div> : null}
      <div className="grid6">
        {list.slice(0, 12).map((s) => (
          <PCard
            key={s.id + ':' + s.episode}
            to={'/anime/' + s.url}
            poster={s.poster}
            title={s.title}
            badge={hhmm(s.next)}
            badgeL={s.mine && s.mine.status !== 'dropped' ? <span className="chip red badge-l">Твоё</span> : null}
            ep={`${s.episode}-я серия${s.next <= nowSec ? ' уже вышла' : ''}`}
            hot={s.next <= nowSec}
          />
        ))}
      </div>
    </section>
  );
}

type Card = AnimeCard & { mine: { status: string; episode: number } | null };

/** Онгоинги: что выходит сейчас, по популярности на Yummy. Лента с прокруткой, у каждой — сколько серий вышло и когда следующая. */
function OngoingRow() {
  const r = useLoad(() => api.get<{ items: Card[] }>('/api/anime/catalog' + qs({ sort: 'popular', status: 'ongoing', limit: 18 })), []);
  const now = Math.floor(Date.now() / 1000);
  return (
    <section className="sec">
      <SecHead title="Онгоинги" to="/catalog/ongoing" />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Sk6 /> : null}
      <div className="hscroll" role="list">
        {(r.data?.items || []).map((a) => {
          const aired = a.episodes?.aired || 0, total = a.episodes?.count || 0;
          const next = a.episodes?.next && a.episodes.next > now ? a.episodes.next : null;
          return (
            <div role="listitem" key={a.id} className="hscroll-item">
              <PCard
                to={'/anime/' + a.url}
                poster={a.poster}
                title={a.title}
                badge={aired ? (total ? `${aired}/${total}` : aired) : null}
                badgeL={a.mine && a.mine.status !== 'dropped' ? <span className="chip red badge-l">Твоё</span> : null}
                ep={next ? `${aired + 1}-я через ${countdown(next - now)}` : aired ? `${aired} ${plural(aired, 'серия', 'серии', 'серий')} вышло` : 'Ждём первую серию'}
                hot={!!next && next - now < 86400}
                progress={total ? aired / total : undefined}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Популярное на Yummy Anime: общий топ сайта (не личный список). */
type FriendWatch = { friend: { handle: string; displayName: string; avatar: string | null }; anime: { id: number; url: string; title: string; poster: string | null }; episode: number; at: number };
/** «Друзья смотрят»: что взаимные друзья отмечали за двое суток (если их списки открыты). Пусто — блок не показываем. */
function FriendsWatching() {
  const { user } = useAuth();
  const r = useLoad(() => (user ? api.get<{ items: FriendWatch[] }>('/api/social/friends-watching') : Promise.resolve({ items: [] as FriendWatch[] })), [user?.id]);
  if (!r.data?.items.length) return null;
  return (
    <section className="sec">
      <SecHead title="Друзья смотрят" to="/people" />
      <div className="fw-row">
        {r.data.items.map((w) => (
          <Link key={w.friend.handle + w.anime.id} to={'/anime/' + w.anime.url} className="fw-card">
            <Poster src={w.anime.poster} alt="" className="fw-poster" />
            <span className="fw-who">
              {w.friend.avatar ? <img src={w.friend.avatar} alt="" /> : <b aria-hidden="true">{Array.from(w.friend.displayName)[0]?.toUpperCase()}</b>}
              <span className="ellipsis">{w.friend.displayName}</span>
            </span>
            <span className="fw-t clamp2">{w.anime.title}</span>
            <span className="fw-m">{w.episode}-я серия · {ago(w.at)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function TopRow() {
  const top = useLoad(() => api.get<{ items: Card[] }>('/api/anime/catalog' + qs({ sort: 'popular', limit: 12 })), []);
  return (
    <section className="sec">
      <SecHead title="Популярное" to="/top" />
      {top.error ? <ErrorBox text={top.error} retry={top.reload} /> : null}
      {!top.data && !top.error ? <Sk6 /> : null}
      <div className="grid6">
        {(top.data?.items || []).slice(0, 12).map((t, i) => (
          <PCard
            key={t.id}
            to={'/anime/' + t.url}
            poster={t.poster}
            title={t.title}
            badgeL={<span className="chip badge-l rank-badge">{i + 1}</span>}
            badge={t.rating ? <><I.star size={12} style={{ color: 'var(--yellow)' }} />{t.rating.toFixed(1)}</> : null}
            meta={[t.kind, t.year, t.views ? compactNum(t.views) + ' просм.' : null].filter(Boolean).join(', ')}
          />
        ))}
      </div>
    </section>
  );
}

function GuestHome() {
  const top = useLoad(() => api.get<{ items: Card[] }>('/api/anime/catalog' + qs({ sort: 'popular', status: 'ongoing', limit: 1 })), []);
  const sched = useLoad(() => api.get<Sched>('/api/schedule'), []);
  const first = top.data?.items[0];
  return (
    <div className="page">
      <Ambient src={first ? fullPoster(first.poster) : null} />
      <main className="wrap col" style={{ gap: 40, paddingTop: 20, paddingBottom: 64 }}>
        <section className="slider grain grain-fill" >
          <div className="col">
            <h1 className="hero-title hero-head">Где ты остановился и что смотреть дальше</h1>
            <p style={{ fontSize: 15, color: 'var(--text-2)', margin: 0 }}>Трекер серий, подборки, гайды по франшизам, расписание и сообщество — всё в одном месте.</p>
            <div className="row">
              <Link className="btn primary lg" to="/register">Создать аккаунт</Link>
              <Link className="btn lg" to="/login">Войти</Link>
            </div>
          </div>
          {first ? (
            <Link to={'/anime/' + first.url} className="slider-poster" aria-label={'Открыть «' + first.title + '»'}>
              <Poster src={first.poster} alt={'Постер «' + first.title + '»'} />
            </Link>
          ) : null}
        </section>
        <OngoingRow />
        <DaySchedule sched={sched.data} error={sched.error} reload={sched.reload} />
        <NewsBlock />
        <TopRow />
      </main>
    </div>
  );
}
