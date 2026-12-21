import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Author, Comment } from '../../shared/community';
import type { PublicProfile as Profile, ReportReason, TasteComparison } from '../../shared/social';
import type { Status } from '../../shared/types';
import { STATUS_LABEL, STATUS_ORDER } from '../../shared/types';
import { Avatar } from '../components/Avatar';
import { FeedComment } from '../components/Comments';
import { PCard } from '../components/layout';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ago, countdown, dayWords, fmtDate, hhmm, MONTH_GEN, plural } from '../lib/format';
import { NewsCard } from './News';
import type { NewsPage } from '../../shared/news';
import type { CollectionSummary } from '../../shared/platform';
import { AchievementGrid, BadgeShelf, LevelCard } from '../components/Achievements';
import { SecretShelf, SecretsCard, ViewerTab } from '../components/FunProfile';
import type { ListPrefs, ProfileOverview } from '../../shared/community';
import { DEFAULT_LIST_PREFS, LINK_SERVICES } from '../../shared/community';
import { BrandIcon } from '../components/BrandIcon';
import { ShareButton } from '../components/ShareCard';
import { OwnerBadge } from '../components/OwnerBadge';
import { Select, useConfirm } from '../components/ds';
import { PersonCard } from './People';
import './social.css';

const REASONS: Record<ReportReason, string> = { spam: 'Спам', offensive: 'Оскорбительный контент', impersonation: 'Выдаёт себя за другого', other: 'Другое' };
type Tab = 'overview' | 'viewer' | 'lists' | 'news' | 'collections' | 'badges' | 'comments' | 'tops' | 'friends';

export default function PublicProfile() {
  const { handle } = useParams();
  return <ProfileBody key={handle} handle={handle ?? ''} />;
}

const joined = (t: number) => {
  const d = new Date(t * 1000);
  return `на сайте с ${MONTH_GEN[d.getMonth()]} ${d.getFullYear()}`;
};

function ProfileBody({ handle }: { handle: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const base = '/api/social/profiles/' + encodeURIComponent(handle);
  const r = useLoad(() => api.get<Profile>(base), [handle, user?.id]);
  const [busy, setBusy] = useState(false);
  const [taste, setTaste] = useState<TasteComparison | null>(null);
  const [menu, setMenu] = useState<'main' | 'report' | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);
  const p = r.data;
  useEffect(() => {
    if (p) document.title = p.displayName + ' — Nya Anime';
    return () => { document.title = 'Nya Anime'; };
  }, [p]);
  const act = async (action: string, remove = false) => {
    setBusy(true);
    setMenu(null);
    try { await (remove ? api.del(base + '/' + action) : api.post(base + '/' + action)); r.reload(); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const compare = async () => {
    setMenu(null);
    try { setTaste(await api.get<TasteComparison>(base + '/compare')); } catch (e: any) { toast(e.message); }
  };
  const report = async (reason: ReportReason) => {
    setMenu(null);
    try { await api.post(base + '/report', { reason }); toast('Жалоба отправлена'); } catch (e: any) { toast(e.message); }
  };
  const share = async () => {
    setMenu(null);
    try { await navigator.clipboard.writeText(location.origin + '/u/' + p?.handle); toast('Ссылка скопирована'); } catch { toast('Скопируй адрес из строки браузера'); }
  };
  if (r.error) return <main className="wrap"><div style={{ height: 28 }} /><ErrorBox text={r.error} retry={r.reload} /></main>;
  if (!p) return <main className="wrap"><div style={{ height: 28 }} /><Skeleton h={220} r={14} /></main>;
  const x = p.extra;
  const lists = x?.lists;
  const ov = x?.overview ?? null;
  const ach = p.stats?.achievements ?? null;
  const listTotal = lists ? Object.values(lists.counts).reduce((a, b) => a + (b || 0), 0) : 0;
  const hasOverview = !!(ov || (lists && listTotal) || x?.listsHidden);
  const current: Tab = tab ?? (hasOverview ? 'overview' : 'comments');
  const tabs: [Tab, string, number | null][] = [
    ...(hasOverview ? [['overview', 'Обзор', null] as [Tab, string, null]] : []),
    ...(lists ? [['lists', 'Списки', listTotal] as [Tab, string, number]] : []),
    ...(ach ? [['viewer', 'Зритель', null] as [Tab, string, null], ['badges', 'Достижения', ach.unlocked] as [Tab, string, number]] : []),
    ['news', 'Новости', x?.posts ?? null],
    ['collections', 'Коллекции', x?.collections ?? null],
    ['comments', 'Комментарии', x?.comments ?? null],
    ...(p.tops.length ? [['tops', 'Топы', p.tops.length] as [Tab, string, number]] : []),
    ['friends', 'Друзья', x?.friends ?? null],
  ];
  const cover = ov?.favorites[0]?.poster || lists?.watching?.[0]?.poster || x?.avatar || null;
  const banner = x?.banner ?? null;
  const online = x?.online ?? null;
  const go = (t: Tab) => () => { setTab(t); document.getElementById('pf-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  type Num = [string, number, Tab | null, string, React.ReactNode];
  const nums: Num[] = [
    ...(p.stats ? [[plural(p.stats.completed, 'тайтл досмотрен', 'тайтла досмотрено', 'тайтлов досмотрено'), p.stats.completed, lists ? 'lists' : null, '#3ecf8e', <I.check size={16} />] as Num,
      [plural(p.stats.episodes, 'серия', 'серии', 'серий'), p.stats.episodes, null, '#ff7d92', <I.play size={16} />] as Num] : []),
    ...(ov ? [[plural(ov.hours, 'час', 'часа', 'часов') + ' в аниме', ov.hours, null, '#ffd86b', <I.clock size={16} />] as Num] : []),
    [plural(x?.friends ?? 0, 'друг', 'друга', 'друзей'), x?.friends ?? 0, 'friends', '#7fb8ff', <I.users size={16} />],
  ];
  return (
    <main className="wrap col" style={{ gap: 22, paddingTop: 24, paddingBottom: 64 }}>
      <section className="pf-hero">
        <div className={'pf-cover' + (banner ? ' own' : '')} aria-hidden="true">{banner ? <img src={banner} alt="" /> : cover ? <img src={cover} alt="" /> : null}</div>
        <div className="pf-hero-in">
          <div className="pf-ava"><Avatar a={{ displayName: p.displayName, avatar: x?.avatar ?? null }} size={120} />{online?.online ? <span className="pf-online" title="Сейчас на сайте" /> : null}</div>
          <div className="grow col" style={{ gap: 8, minWidth: 0 }}>
            <div className="col" style={{ gap: 8 }}>
              <div className="pf-namerow">
                <h1 className="pf-name">{p.displayName}</h1>
                {x?.badge === 'owner' ? <OwnerBadge /> : null}
                {ach ? <span className="lvl-pill" title={`${ach.level.xp} опыта`}><I.trophy size={12} />ур. {ach.level.level} · {ach.level.title}</span> : null}
                {p.viewer.mutual ? <span className="chip green"><I.users size={12} />В друзьях</span> : null}
              </div>
              <div className="pf-meta">
                <span className="pf-handle">@{p.handle}</span>
                {online ? (
                  <span className={'pf-meta-i' + (online.online ? ' on' : '')}><span className="dot" />{online.online ? 'Сейчас на сайте' : online.lastSeen ? `Был(а) ${ago(online.lastSeen)}` : 'Давно не заходил(а)'}</span>
                ) : null}
                {x?.joinedAt ? <span className="pf-meta-i"><I.calendar size={13} />{joined(x.joinedAt)}</span> : null}
                {online && online.streak > 1 ? <span className="pf-meta-i streak" title={`Рекорд: ${online.best}`}><I.flame size={13} />{online.streak} {plural(online.streak, 'день', 'дня', 'дней')} подряд</span> : null}
              </div>
            </div>
            {x?.bio ? <p className="profile-bio">{x.bio}</p> : null}
            {x && Object.keys(x.links ?? {}).length ? (
              <div className="pf-links">
                {LINK_SERVICES.filter((sv) => x.links[sv.id]).map((sv) => {
                  const v = x.links[sv.id]!;
                  const ok = !!x.verified?.includes(sv.id);
                  const href = sv.url?.(v) ?? null, label = sv.text ? sv.text(v) : v;
                  return href ? (
                    <a key={sv.id} className={'pf-link s-' + sv.id + (ok ? ' verified' : '')} href={href} target="_blank" rel="noopener noreferrer nofollow ugc" title={sv.label + (ok ? ' — аккаунт привязан к Nya' : '')}><span className="link-ico"><BrandIcon id={sv.id} /></span>{label}{ok ? <span className="pf-verified" aria-label="подтверждено"><I.check size={11} /></span> : null}</a>
                  ) : (
                    <button key={sv.id} className={'pf-link s-' + sv.id} title={`${sv.label}: скопировать`} onClick={() => navigator.clipboard.writeText(v).then(() => toast({ text: `${sv.label}: ${v} — скопировано`, kind: 'success' }))}><span className="link-ico"><BrandIcon id={sv.id} /></span>{label}</button>
                  );
                })}
              </div>
            ) : null}
          </div>
          <div className="row pf-acts" style={{ gap: 8, alignSelf: 'flex-start' }}>
            {p.viewer.own ? <ShareButton kind="profile" name={p.displayName} handle={p.handle} label="Карточка профиля"
              stats={nums.map(([l, v]) => ({ label: l, value: String(v) }))} posters={[...(ov?.favorites ?? []), ...(lists?.watching ?? [])].map((f) => f.poster).slice(0, 4)} /> : null}
            {p.viewer.own ? <Link className="btn ghost sm" to="/profile">Настроить профиль</Link> : user ? (
              <>
                {x?.canMessage ? <Link className="btn ghost sm" to={'/messages/' + p.handle}><I.chat size={15} />Написать</Link> : null}
                <FriendButton p={p} busy={busy} act={act} />
              </>
            ) : <Link className="btn primary sm" to={'/login?next=' + encodeURIComponent('/u/' + p.handle)}><I.plus size={14} />В друзья</Link>}
            <div className="cmt-more" ref={menuRef}>
              <button className="icon-btn" aria-label="Ещё" aria-expanded={!!menu} onClick={() => setMenu(menu ? null : 'main')}><I.more size={16} /></button>
              {menu === 'main' ? (
                <div className="pop-menu" role="menu" style={{ left: 'auto', right: 0, top: 42 }}>
                  <button role="menuitem" onClick={share}>Скопировать ссылку</button>
                  {p.viewer.canCompare ? <button role="menuitem" onClick={compare}>Сравнить вкусы</button> : null}
                  {user && !p.viewer.own ? <button role="menuitem" onClick={() => setMenu('report')}>Пожаловаться</button> : null}
                  {p.viewer.canBlock ? <button role="menuitem" onClick={async () => { setMenu(null); if (p.viewer.blocked || (await confirm({ title: `Заблокировать ${p.displayName}?`, text: 'Вы не сможете писать друг другу, дружба и заявки отменятся, его комментарии скроются у тебя.', ok: 'Заблокировать', danger: true }))) void act('block', p.viewer.blocked); }}>{p.viewer.blocked ? 'Разблокировать' : 'Заблокировать'}</button> : null}
                </div>
              ) : menu === 'report' ? (
                <div className="pop-menu" role="menu" style={{ left: 'auto', right: 0, top: 42 }}>
                  {(Object.keys(REASONS) as ReportReason[]).map((k) => <button key={k} role="menuitem" onClick={() => void report(k)}>{REASONS[k]}</button>)}
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div className="pf-statbar">
          {nums.map(([label, n, t, c, ico]) => {
            const inner = <><span className="pf-sb-ico" style={{ ['--c' as string]: c }}>{ico}</span><span className="col"><b>{n.toLocaleString('ru-RU')}</b><small>{label}</small></span></>;
            return t ? <button key={label} onClick={go(t)}>{inner}</button> : <div key={label}>{inner}</div>;
          })}
        </div>
        {ach && ach.unlocked ? (
          <button className="pf-shelf" onClick={go('badges')} aria-label="Открыть достижения">
            <span className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}><SecretShelf base={base} size={40} /><BadgeShelf s={ach} max={10} size={40} /></span>
            <span className="muted" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{ach.unlocked} из {ach.items.length} · все достижения</span>
          </button>
        ) : null}
      </section>

      {taste ? (
        <section className="card row" style={{ padding: '14px 18px', gap: 14 }}>
          <b>Совпадение вкусов:</b>
          {taste.state === 'insufficient' ? <span className="muted" style={{ fontSize: 14 }}>нужно минимум 10 общих оценённых тайтлов</span> : (
            <><span className="chip accent">{taste.band === 'high' ? 'Высокое' : taste.band === 'medium' ? 'Среднее' : 'Низкое'}</span><span className="muted" style={{ fontSize: 13 }}>общих оценок: {taste.shared}</span></>
          )}
        </section>
      ) : null}

      <nav id="pf-tabs" className="sec-nav anchor" aria-label="Разделы профиля">
        <div className="sec-nav-in" role="tablist">
          {tabs.map(([k, l, n]) => (
            <a key={k} href={'#' + k} role="tab" aria-selected={current === k} aria-current={current === k ? 'true' : undefined} onClick={(e) => { e.preventDefault(); setTab(k); }}>{l}{n !== null ? <span className="faint">{n}</span> : null}</a>
          ))}
        </div>
      </nav>

      {current === 'overview' && x?.listsHidden ? <div className="locked-note"><I.lock size={16} />Списки скрыты настройками приватности{!user ? ' — возможно, они видны после входа' : ''}</div> : null}
      {current === 'overview' ? <Overview ov={ov} lists={lists ?? null} ach={ach} onTab={(t) => go(t)()} /> : null}
      {current === 'lists' && lists ? <Lists lists={lists} prefs={x!.listPrefs ?? DEFAULT_LIST_PREFS} /> : null}
      {current === 'badges' && ach ? <div className="col" style={{ gap: 18 }}><SecretsCard base={base} /><AchievementGrid s={ach} /></div> : null}
      {current === 'viewer' && ach ? <ViewerTab base={base} own={p.viewer.own} /> : null}
      {current === 'comments' ? <ProfileComments base={base} /> : null}
      {current === 'tops' ? <div className="col" style={{ gap: 16 }}>{p.tops.map((top, i) => (
        <div key={i} className="card col" style={{ padding: 18, gap: 12 }}>
          <h3 className="h3">{top.name}</h3>
          <div className="social-tops">
            {top.items.map((a, n) => (
              <Link key={a.id} to={'/anime/' + a.url} className="row" style={{ gap: 10, minWidth: 0 }}>
                <span className="faint" style={{ minWidth: 20 }}>{n + 1}</span>
                <Poster src={a.poster} alt="" style={{ width: 40, borderRadius: 6, flexShrink: 0 }} />
                <strong style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{a.title}</strong>
              </Link>
            ))}
          </div>
        </div>
      ))}</div> : null}
      {current === 'friends' ? <People url={base + '/friends'} empty="Друзей пока нет" /> : null}
      {current === 'news' ? <ProfileNews base={base} own={p.viewer.own} /> : null}
      {current === 'collections' ? <ProfileCollections base={base} own={p.viewer.own} /> : null}
    </main>
  );
}

const STATUS_COLOR: Record<Status, string> = { watching: '#5aa9ff', planned: '#a78bfa', completed: '#4ade80', paused: '#e8b64a', dropped: '#ff5a6e' };

function Overview({ ov, lists, ach, onTab }: { ov: ProfileOverview | null; lists: NonNullable<Profile['extra']>['lists']; ach: NonNullable<Profile['stats']>['achievements'] | null; onTab: (t: Tab) => void }) {
  const counts = lists?.counts ?? {};
  const total = STATUS_ORDER.reduce((n, s) => n + (counts[s] ?? 0), 0);
  const watching = lists?.watching ?? [];
  const maxG = Math.max(1, ...(ov?.genres.map((g) => g.n) ?? [1]));
  return (
    <div className="pf-grid">
      <div className="col" style={{ gap: 26, minWidth: 0 }}>
        {watching.length ? (
          <section className="col" style={{ gap: 12 }}>
            <h2 className="h2">Сейчас смотрит</h2>
            <div className="grid5">
              {watching.slice(0, 5).map((a) => <PCard key={a.id} to={'/anime/' + a.url} poster={a.poster} title={a.title} meta={`${a.episode}${a.total ? ' из ' + a.total : ''} ${plural(a.episode, 'серия', 'серии', 'серий')}`} progress={a.total ? a.episode / a.total : undefined} />)}
            </div>
          </section>
        ) : null}
        {ov?.favorites.length ? (
          <section className="col" style={{ gap: 12 }}>
            <h2 className="h2">Любимое</h2>
            <div className="pf-favs">
              {ov.favorites.map((a, i) => (
                <Link key={a.id} to={'/anime/' + a.url} className={'pf-fav' + (i === 0 ? ' big' : '')}>
                  <Poster src={a.poster} alt="" />
                  <span>{a.title}</span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
        {ov ? <StatsBlocks ov={ov} counts={counts} streak={ach?.items.find((i) => i.id === 'streak')?.value ?? null} binge={ach?.items.find((i) => i.id === 'binge')?.value ?? null} /> : null}
        {ov ? <Activity days={ov.activity} /> : null}
      </div>
      <aside className="col" style={{ gap: 16, minWidth: 0 }}>
        {total ? (
          <section className="card pad col" style={{ gap: 12 }}>
            <h2 className="h3">Списки</h2>
            <div className="pf-statusbar">{STATUS_ORDER.filter((s) => counts[s]).map((s) => <i key={s} style={{ flex: counts[s], background: STATUS_COLOR[s] }} />)}</div>
            <div className="col" style={{ gap: 6 }}>
              {STATUS_ORDER.filter((s) => counts[s]).map((s) => (
                <button key={s} className="pf-status-row" onClick={() => onTab('lists')}><i style={{ background: STATUS_COLOR[s] }} />{STATUS_LABEL[s]}<b>{counts[s]}</b></button>
              ))}
            </div>
          </section>
        ) : null}
        {ov?.genres.length ? (
          <section className="card pad col" style={{ gap: 10 }}>
            <h2 className="h3">Любимые жанры</h2>
            {ov.genres.map((g) => (
              <div key={g.name} className="col" style={{ gap: 4 }}>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 14 }}><span>{g.name}</span><span className="faint">{g.n}</span></div>
                <span className="pf-gbar"><i style={{ width: Math.round((g.n / maxG) * 100) + '%' }} /></span>
              </div>
            ))}
          </section>
        ) : null}
        {ach ? (
          <section className="card pad col" style={{ gap: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}><h2 className="h3">Достижения</h2><span className="faint" style={{ fontSize: 13 }}>{ach.unlocked} / {ach.items.length}</span></div>
            <LevelCard s={ach} compact />
            {ach.unlocked ? <BadgeShelf s={ach} max={8} size={42} /> : <span className="muted" style={{ fontSize: 14 }}>Пока ни одного</span>}
            <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => onTab('badges')}>Все достижения</button>
          </section>
        ) : null}
      </aside>
    </div>
  );
}

/** Тепловая карта: 12 недель, столбец — неделя, строка — день недели. */
function Activity({ days }: { days: Record<string, number> }) {
  const cells: { d: string; n: number }[] = [];
  const today = new Date();
  const end = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const wd = (end.getUTCDay() + 6) % 7;
  const start = new Date(end.getTime() - (11 * 7 + wd) * 86400000);
  for (let t = start.getTime(); t <= end.getTime(); t += 86400000) {
    const d = new Date(t).toISOString().slice(0, 10);
    cells.push({ d, n: days[d] ?? 0 });
  }
  const sum = cells.reduce((n, c) => n + c.n, 0);
  const lvl = (n: number) => (n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 12 ? 3 : 4);
  return (
    <section className="col" style={{ gap: 12 }}>
      <h2 className="h2">Активность</h2>
      <div className="pf-act card">
        <div className="pf-heat" role="img" aria-label={`${sum} серий за 12 недель`}>
          {cells.map((c) => <i key={c.d} className={'l' + lvl(c.n)} title={`${dayWords(c.d)}: ${c.n} ${plural(c.n, 'серия', 'серии', 'серий')}`} />)}
        </div>
        <div className="pf-act-stats">
          <div><b>{sum}</b><span>{plural(sum, 'серия', 'серии', 'серий')} за 12 недель</span></div>
          <div><b>{Math.round(sum / 12)}</b><span>в среднем за неделю</span></div>
          <div className="pf-heat-legend"><span>меньше</span>{[0, 1, 2, 3, 4].map((l) => <i key={l} className={'l' + l} />)}<span>больше</span></div>
        </div>
      </div>
    </section>
  );
}

type VisitorSort = 'owner' | 'title' | 'progress' | 'year' | 'next';
const VISITOR_SORT: { value: VisitorSort; label: string }[] = [
  { value: 'owner', label: 'Как у автора' }, { value: 'title', label: 'По названию' }, { value: 'progress', label: 'По прогрессу' }, { value: 'year', label: 'По году' }, { value: 'next', label: 'Скоро новая серия' },
];

type ListKey = Status | 'favorites';
const LIST_LABEL: Record<ListKey, string> = { ...STATUS_LABEL, favorites: 'Избранное' };

function Lists({ lists, prefs }: { lists: NonNullable<NonNullable<Profile['extra']>['lists']>; prefs: ListPrefs }) {
  const favCount = lists.favorites?.length ?? 0;
  const have: ListKey[] = [...(favCount ? (['favorites'] as ListKey[]) : []), ...STATUS_ORDER.filter((s) => lists.counts[s])];
  const [s, setS] = useState<ListKey>(have.find((k) => k !== 'favorites') ?? have[0] ?? 'watching');
  const [view, setView] = useState(prefs.view);
  const [sort, setSort] = useState<VisitorSort>('owner');
  if (!have.length) return <div className="empty">Списки пока пустые</div>;
  const raw = (s === 'favorites' ? lists.favorites : lists[s]) ?? [];
  const items = sort === 'owner' ? raw : [...raw].sort((a, b) =>
    sort === 'title' ? a.title.localeCompare(b.title, 'ru') : sort === 'year' ? (b.year ?? 0) - (a.year ?? 0) : sort === 'next' ? (a.next?.at ?? Infinity) - (b.next?.at ?? Infinity) : (b.total ? b.episode / b.total : 0) - (a.total ? a.episode / a.total : 0));
  const n = s === 'favorites' ? favCount : lists.counts[s] ?? 0;
  const progress = s === 'watching' || s === 'paused';
  const nowSec = Math.floor(Date.now() / 1000);
  const timer = (a: (typeof raw)[number]) => a.next ? <span className="next-timer" title={`${a.next.episode}-я серия: ${fmtDate(a.next.at)}, ${hhmm(a.next.at)}`}><I.clock size={11} />{countdown(a.next.at - nowSec)}</span> : null;
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="list-bar">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {have.map((k) => <button key={k} className="pill-toggle" aria-pressed={k === s} onClick={() => setS(k)}>{k === 'favorites' ? <I.heartFill size={12} style={{ color: 'var(--accent-soft)', marginRight: 4, verticalAlign: '-1px' }} /> : null}{LIST_LABEL[k]} <span style={{ opacity: 0.6 }}>{k === 'favorites' ? favCount : lists.counts[k]}</span></button>)}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Select<VisitorSort> label="Порядок" size="sm" value={sort} options={VISITOR_SORT} onChange={setSort} />
          <div className="seg" role="radiogroup" aria-label="Вид">
            <button role="radio" aria-checked={view === 'grid'} title="Постеры" aria-label="Постеры" onClick={() => setView('grid')}><I.grid size={13} /></button>
            <button role="radio" aria-checked={view === 'list'} title="Строки" aria-label="Строки" onClick={() => setView('list')}><I.list size={13} /></button>
          </div>
        </div>
      </div>
      {view === 'grid' ? (
        <div className="grid5">
          {items.map((a) => (
            <PCard key={a.id} to={'/anime/' + a.url} poster={a.poster} title={a.title} badgeL={timer(a) ?? undefined}
              meta={progress ? `${a.episode}${a.total ? ' из ' + a.total : ''} ${plural(a.episode, 'серия', 'серии', 'серий')}` : a.year ? String(a.year) : undefined}
              progress={progress && a.total ? a.episode / a.total : undefined} />
          ))}
        </div>
      ) : (
        <div className="list-rows">
          {items.map((a, i) => (
            <Link key={a.id} to={'/anime/' + a.url} className="list-row">
              <span className="faint list-n">{i + 1}</span>
              <Poster src={a.poster} alt="" style={{ width: 40, borderRadius: 8, flexShrink: 0 }} />
              <span className="grow col" style={{ gap: 4, minWidth: 0 }}>
                <b style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{a.title}</b>
                {progress && a.total ? <span className="bar" style={{ maxWidth: 220 }}><i style={{ width: Math.round((a.episode / a.total) * 100) + '%' }} /></span> : null}
              </span>
              {timer(a)}
              <span className="faint" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{progress ? `${a.episode}${a.total ? ' / ' + a.total : ''}` : a.year ?? ''}</span>
            </Link>
          ))}
        </div>
      )}
      {n > items.length ? <span className="faint" style={{ fontSize: 13 }}>Показаны {items.length} из {n}</span> : null}
    </div>
  );
}

function ProfileComments({ base }: { base: string }) {
  const r = useLoad(() => api.get<{ items: Comment[]; nextCursor: number | null }>(base + '/comments'), [base]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const more = async () => {
    if (!r.data?.nextCursor) return;
    setBusy(true);
    try {
      const n = await api.get<{ items: Comment[]; nextCursor: number | null }>(base + '/comments?before=' + r.data.nextCursor);
      r.setData((d) => d && { items: [...d.items, ...n.items], nextCursor: n.nextCursor });
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  if (!r.data) return <Skeleton h={160} r={14} />;
  if (!r.data.items.length) return <div className="empty">Комментариев пока нет</div>;
  return (
    <div className="c2-list feed">
      {r.data.items.map((c) => <FeedComment key={c.id} c={c} />)}
      {r.data.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center', marginTop: 12 }} disabled={busy} onClick={more}>Показать ещё</button> : null}
    </div>
  );
}

function People({ url, empty }: { url: string; empty: string }) {
  const r = useLoad(() => api.get<{ items: (Author & { banner?: string | null })[] }>(url), [url]);
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  if (!r.data) return <Skeleton h={120} r={14} />;
  if (!r.data.items.length) return <div className="empty">{empty}</div>;
  return <div className="social-people">{r.data.items.map((a) => <PersonCard key={a.handle} p={a} />)}</div>;
}

/** Кнопка дружбы: добавить, отменить заявку, принять или отклонить входящую, удалить из друзей. */
function FriendButton({ p, busy, act }: { p: Profile; busy: boolean; act: (action: string, remove?: boolean) => Promise<void> }) {
  const confirm = useConfirm();
  const v = p.viewer;
  if (!v.canInteract && !v.following && !v.incoming) return null;
  if (v.mutual) return (
    <button className="btn ghost sm" disabled={busy} title="Удалить из друзей" onClick={async () => { if (await confirm({ title: `Удалить ${p.displayName} из друзей?`, text: 'Связь пропадёт у вас обоих. Добавить снова можно в любой момент.', ok: 'Удалить', danger: true })) void act('follow', true); }}>
      <I.check size={14} />Друзья
    </button>
  );
  if (v.incoming) return (
    <>
      <button className="btn primary sm" disabled={busy} onClick={() => act('follow')}><I.check size={14} />Принять заявку</button>
      <button className="btn ghost sm" disabled={busy} onClick={() => act('decline')}>Отклонить</button>
    </>
  );
  if (v.following) return <button className="btn ghost sm" disabled={busy} title="Отменить заявку" onClick={() => act('follow', true)}><I.clock size={14} />Заявка отправлена</button>;
  return <button className="btn primary sm" disabled={busy} onClick={() => act('follow')}><I.plus size={14} />В друзья</button>;
}

function ProfileNews({ base, own }: { base: string; own: boolean }) {
  const r = useLoad(() => api.get<NewsPage>(base + '/news'), [base]);
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  if (!r.data) return <Skeleton h={160} r={14} />;
  if (!r.data.items.length) return <div className="empty">{own ? <>Ты ещё ничего не публиковал(а). <Link className="link" to="/news?new=1">Написать новость</Link></> : 'Новостей пока нет'}</div>;
  return <div className="news-list">{r.data.items.map((n) => <NewsCard key={n.id} n={n} onChange={(x) => r.setData((d) => d && { ...d, items: x ? d.items.map((y) => (y.id === x.id ? x : y)) : d.items.filter((y) => y.id !== n.id) })} />)}</div>;
}

function ProfileCollections({ base, own }: { base: string; own: boolean }) {
  const r = useLoad(() => api.get<{ items: CollectionSummary[] }>(base + '/collections'), [base]);
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  if (!r.data) return <Skeleton h={160} r={14} />;
  if (!r.data.items.length) return <div className="empty">{own ? <>Открытых коллекций нет. Открой коллекцию для профиля на её странице в <Link className="link" to="/collections">Подборках</Link>.</> : 'Открытых коллекций нет'}</div>;
  return (
    <div className="coll-grid">
      {r.data.items.map((c) => (
        <Link key={c.id} to={own ? '/collections/' + c.id : '/c/' + c.id} className="coll-card">
          <div className="coll-stack">{[0, 1, 2].map((i) => c.posters[i] ? <img key={i} src={c.posters[i]} alt="" /> : <span key={i} />)}</div>
          <b>{c.name}</b>
          <span className="faint" style={{ fontSize: 13 }}>{c.count} {plural(c.count, 'тайтл', 'тайтла', 'тайтлов')}{own && !c.isPublic ? ' · видна только тебе' : ''}</span>
        </Link>
      ))}
    </div>
  );
}

const FORMAT_COLORS = ['#ff7d92', '#7fb8ff', '#ffd86b', '#5fe3d0', '#b58cff', '#ff9f43'];
const scoreColor = (i: number) => (i >= 8 ? '#3ecf8e' : i >= 6 ? '#ffd86b' : i >= 4 ? '#ff9f43' : '#ff5a6e');

/** Витрина статистики для гостей профиля: крупные плитки со значками, кольцо форматов, полоса списков, оценки. */
function StatsBlocks({ ov, counts, streak, binge }: { ov: ProfileOverview; counts: Partial<Record<Status, number>>; streak: number | null; binge: number | null }) {
  const sMax = Math.max(1, ...ov.scoreDist);
  const rated = ov.scoreDist.reduce((a, b) => a + b, 0);
  const avg = rated ? ov.scoreDist.reduce((n, c, i) => n + c * (i + 1), 0) / rated : 0;
  const fmtTotal = ov.timeByFormat.reduce((n, f) => n + f.hours, 0);
  const stTotal = STATUS_ORDER.reduce((n, st) => n + (ov.timeByStatus[st] ?? 0), 0);
  const days = Math.floor(ov.hours / 24);
  const R = 42, C = 2 * Math.PI * R;
  let acc = 0;
  const tiles: { ico: React.ReactNode; c: string; v: string; l: string }[] = [
    { ico: <I.clock size={18} />, c: '#ffd86b', v: ov.hours.toLocaleString('ru-RU') + ' ч', l: days ? `≈ ${days} ${plural(days, 'сутки', 'суток', 'суток')} в аниме` : 'в аниме' },
    { ico: <I.check size={18} />, c: '#3ecf8e', v: String(counts.completed ?? 0), l: plural(counts.completed ?? 0, 'тайтл досмотрен', 'тайтла досмотрено', 'тайтлов досмотрено') },
    { ico: <I.flame size={18} />, c: '#ff9f43', v: String(streak ?? 0), l: 'дней подряд — рекорд' },
    { ico: <I.bolt size={18} />, c: '#b58cff', v: String(binge ?? 0), l: 'серий за день — рекорд' },
    { ico: <I.calendar size={18} />, c: '#7fb8ff', v: String(ov.activeDays), l: plural(ov.activeDays, 'день', 'дня', 'дней') + ' с просмотром' },
    { ico: <I.star size={18} />, c: '#ff7d92', v: rated ? avg.toFixed(1) : '—', l: rated ? `средняя из ${rated} ${plural(rated, 'оценки', 'оценок', 'оценок')}` : 'оценок пока нет' },
  ];
  return (
    <section className="col" style={{ gap: 12 }}>
      <h2 className="h2">Статистика</h2>
      <div className="pf-tiles">
        {tiles.map((t) => (
          <div key={t.l} className="pf-tile" style={{ ['--c' as string]: t.c }}>
            <span className="pf-tile-ico">{t.ico}</span>
            <b>{t.v}</b><span>{t.l}</span>
          </div>
        ))}
      </div>
      <div className="stat-cards">
        <div className="card pad col" style={{ gap: 12 }}>
          <h3 className="h3">Форматы</h3>
          {fmtTotal ? (
            <div className="pf-donut-row">
              <svg viewBox="0 0 100 100" className="pf-donut" role="img" aria-label={'Время по форматам: ' + ov.timeByFormat.map((f) => `${f.name} ${f.hours} ч`).join(', ')}>
                <circle cx="50" cy="50" r={R} fill="none" stroke="rgb(var(--ink) / 6%)" strokeWidth="12" />
                {ov.timeByFormat.map((f, i) => {
                  const len = (f.hours / fmtTotal) * C;
                  const el = <circle key={f.name} cx="50" cy="50" r={R} fill="none" stroke={FORMAT_COLORS[i % FORMAT_COLORS.length]} strokeWidth="12" strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 50 50)" />;
                  acc += len;
                  return el;
                })}
                <text x="50" y="48" textAnchor="middle" className="pf-donut-v">{fmtTotal.toLocaleString('ru-RU')}</text>
                <text x="50" y="62" textAnchor="middle" className="pf-donut-l">часов</text>
              </svg>
              <div className="col" style={{ gap: 6, minWidth: 0 }}>
                {ov.timeByFormat.map((f, i) => (
                  <span key={f.name} className="pf-legend"><i style={{ background: FORMAT_COLORS[i % FORMAT_COLORS.length] }} />{f.name}<b>{Math.round((f.hours / fmtTotal) * 100)}%</b></span>
                ))}
              </div>
            </div>
          ) : <span className="faint" style={{ fontSize: 14 }}>Пока нет данных</span>}
        </div>
        <div className="card pad col" style={{ gap: 12 }}>
          <h3 className="h3">Списки</h3>
          {stTotal ? (
            <>
              <div className="pf-stack" role="img" aria-label="Время по спискам">
                {STATUS_ORDER.filter((st) => ov.timeByStatus[st]).map((st) => <i key={st} style={{ flex: ov.timeByStatus[st], background: STATUS_COLOR[st] }} title={`${STATUS_LABEL[st]}: ${ov.timeByStatus[st]} ч`} />)}
              </div>
              <div className="col" style={{ gap: 6 }}>
                {STATUS_ORDER.filter((st) => ov.timeByStatus[st] || counts[st]).map((st) => (
                  <span key={st} className="pf-legend"><i style={{ background: STATUS_COLOR[st] }} />{STATUS_LABEL[st]}<span className="faint">{counts[st] ?? 0}</span><b>{(ov.timeByStatus[st] ?? 0).toLocaleString('ru-RU')} ч</b></span>
                ))}
              </div>
            </>
          ) : <span className="faint" style={{ fontSize: 14 }}>Пока нет данных</span>}
        </div>
        <div className="card pad col" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}><h3 className="h3">Оценки</h3>{rated ? <span className="faint" style={{ fontSize: 13 }}>{rated}</span> : null}</div>
          {rated ? (
            <div className="score-dist" role="img" aria-label={`Распределение ${rated} оценок`}>
              {ov.scoreDist.map((c, i) => <div key={i} title={`${i + 1}: ${c}`}><i style={{ height: c ? Math.max(4, (c / sMax) * 90) : 2, opacity: c ? 1 : 0.25, background: scoreColor(i + 1) }} /><span>{i + 1}</span></div>)}
            </div>
          ) : <span className="faint" style={{ fontSize: 14 }}>Оценок пока нет</span>}
        </div>
      </div>
    </section>
  );
}
