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
import { MONTH_GEN, plural } from '../lib/format';
import { SocialStatsPanel } from './Community';
import { PersonCard } from './People';
import './social.css';

const REASONS: Record<ReportReason, string> = { spam: 'Спам', offensive: 'Оскорбительный контент', impersonation: 'Выдаёт себя за другого', other: 'Другое' };
type Tab = 'lists' | 'comments' | 'tops' | 'followers' | 'following';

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
  const current: Tab = tab ?? (lists && Object.values(lists.counts).some(Boolean) ? 'lists' : 'comments');
  const tabs: [Tab, string, number | null][] = [
    ...(lists ? [['lists', 'Списки', Object.values(lists.counts).reduce((a, b) => a + (b || 0), 0)] as [Tab, string, number]] : []),
    ['comments', 'Комментарии', x?.comments ?? null],
    ...(p.tops.length ? [['tops', 'Топы', p.tops.length] as [Tab, string, number]] : []),
    ['followers', 'Подписчики', x?.followers ?? null],
    ['following', 'Подписки', x?.following ?? null],
  ];
  return (
    <main className="wrap col" style={{ gap: 24, paddingTop: 28 }}>
      <section className="profile-head card">
        <Avatar a={{ displayName: p.displayName, avatar: x?.avatar ?? null }} size={104} />
        <div className="grow col" style={{ gap: 6, minWidth: 0 }}>
          <h1 className="h1" style={{ overflowWrap: 'anywhere' }}>{p.displayName}</h1>
          <div className="row" style={{ gap: 10, flexWrap: 'wrap', fontSize: 14 }}>
            <span className="muted">@{p.handle}</span>
            {x?.joinedAt ? <span className="faint">{joined(x.joinedAt)}</span> : null}
            {p.viewer.mutual ? <span className="chip">Взаимная подписка</span> : null}
          </div>
          {x?.bio ? <p className="profile-bio">{x.bio}</p> : null}
        </div>
        <div className="row" style={{ gap: 8, alignSelf: 'flex-start' }}>
          {p.viewer.own ? <Link className="btn ghost sm" to="/profile">Настроить профиль</Link> : user ? (
            <>
              {x?.canMessage ? <Link className="btn ghost sm" to={'/messages/' + p.handle}><I.chat size={15} />Написать</Link> : null}
              {p.viewer.canInteract || p.viewer.following ? (
                <button className={'btn sm' + (p.viewer.following ? ' ghost' : ' primary')} disabled={busy} onClick={() => act('follow', p.viewer.following)}>{p.viewer.following ? 'Вы подписаны' : 'Подписаться'}</button>
              ) : null}
            </>
          ) : <Link className="btn primary sm" to={'/login?next=' + encodeURIComponent('/u/' + p.handle)}>Подписаться</Link>}
          <div className="cmt-more" ref={menuRef}>
            <button className="icon-btn" aria-label="Ещё" aria-expanded={!!menu} onClick={() => setMenu(menu ? null : 'main')}><I.more size={16} /></button>
            {menu === 'main' ? (
              <div className="pop-menu" role="menu" style={{ left: 'auto', right: 0, top: 42 }}>
                <button role="menuitem" onClick={share}>Скопировать ссылку</button>
                {p.viewer.canCompare ? <button role="menuitem" onClick={compare}>Сравнить вкусы</button> : null}
                {user && !p.viewer.own ? <button role="menuitem" onClick={() => setMenu('report')}>Пожаловаться</button> : null}
                {p.viewer.canBlock ? <button role="menuitem" onClick={() => { if (p.viewer.blocked || confirm('Заблокировать? Вы не сможете писать друг другу, подписка отменится, его комментарии скроются у тебя.')) void act('block', p.viewer.blocked); }}>{p.viewer.blocked ? 'Разблокировать' : 'Заблокировать'}</button> : null}
              </div>
            ) : menu === 'report' ? (
              <div className="pop-menu" role="menu" style={{ left: 'auto', right: 0, top: 42 }}>
                {(Object.keys(REASONS) as ReportReason[]).map((k) => <button key={k} role="menuitem" onClick={() => void report(k)}>{REASONS[k]}</button>)}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="side-layout">
        <section className="col" style={{ gap: 16, minWidth: 0 }}>
          <div className="seg" role="tablist" aria-label="Разделы профиля" style={{ alignSelf: 'flex-start' }}>
            {tabs.map(([k, l, n]) => (
              <button key={k} role="tab" aria-selected={current === k} onClick={() => setTab(k)}>{l}{n !== null ? <span className="faint" style={{ fontWeight: 600 }}>{n}</span> : null}</button>
            ))}
          </div>
          {current === 'lists' && lists ? <Lists lists={lists} /> : null}
          {current === 'comments' ? <ProfileComments base={base} /> : null}
          {current === 'tops' ? p.tops.map((top, i) => (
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
          )) : null}
          {current === 'followers' || current === 'following' ? <People url={base + '/' + current} empty={current === 'followers' ? 'Подписчиков пока нет' : 'Ни на кого не подписан'} /> : null}
        </section>
        <aside className="col" style={{ gap: 16 }}>
          {taste ? (
            <section className="card col" style={{ padding: 18, gap: 8 }}>
              <h2 className="h3">Совпадение вкусов</h2>
              {taste.state === 'insufficient' ? <p className="muted" style={{ margin: 0, fontSize: 14 }}>Нужно минимум 10 общих оценённых тайтлов.</p> : (
                <><strong style={{ fontSize: 22 }}>{taste.band === 'high' ? 'Высокое' : taste.band === 'medium' ? 'Среднее' : 'Низкое'}</strong><span className="muted" style={{ fontSize: 13 }}>Общих оценённых тайтлов: {taste.shared}</span></>
              )}
            </section>
          ) : null}
          {p.stats ? <section className="card col" style={{ padding: 18, gap: 12 }}><h2 className="h3">Статистика</h2><SocialStatsPanel stats={p.stats} /></section> : null}
        </aside>
      </div>
    </main>
  );
}

function Lists({ lists }: { lists: NonNullable<NonNullable<Profile['extra']>['lists']> }) {
  const have = STATUS_ORDER.filter((s) => lists.counts[s]);
  const [s, setS] = useState<Status>(have[0] ?? 'watching');
  if (!have.length) return <div className="empty">Списки пока пустые</div>;
  const items = lists[s] ?? [];
  const n = lists.counts[s] ?? 0;
  return (
    <>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {have.map((k) => <button key={k} className="pill-toggle" aria-pressed={k === s} onClick={() => setS(k)}>{STATUS_LABEL[k]} · {lists.counts[k]}</button>)}
      </div>
      <div className="grid5">
        {items.map((a) => (
          <PCard key={a.id} to={'/anime/' + a.url} poster={a.poster} title={a.title}
            meta={s === 'watching' || s === 'paused' ? `${a.episode}${a.total ? ' из ' + a.total : ''} ${plural(a.episode, 'серия', 'серии', 'серий')}` : undefined}
            progress={(s === 'watching' || s === 'paused') && a.total ? a.episode / a.total : undefined} />
        ))}
      </div>
      {n > items.length ? <span className="faint" style={{ fontSize: 13 }}>Показаны последние {items.length} из {n}</span> : null}
    </>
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
    <div className="cmt-list">
      {r.data.items.map((c) => <FeedComment key={c.id} c={c} />)}
      {r.data.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center', marginTop: 12 }} disabled={busy} onClick={more}>Показать ещё</button> : null}
    </div>
  );
}

function People({ url, empty }: { url: string; empty: string }) {
  const r = useLoad(() => api.get<{ items: Author[] }>(url), [url]);
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  if (!r.data) return <Skeleton h={120} r={14} />;
  if (!r.data.items.length) return <div className="empty">{empty}</div>;
  return <div className="social-people">{r.data.items.map((a) => <PersonCard key={a.handle} p={a} />)}</div>;
}
