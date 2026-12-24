import { discussionHref } from '../../shared/community';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Notice, NoticeKind } from '../../shared/notices';
import { Avatar } from '../components/Avatar';
import { useConfirm } from '../components/ds';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { ago, MONTH_GEN } from '../lib/format';
import { cleanText } from '../lib/filters';

type Page = { items: Notice[]; nextCursor: number | null };
type Group = 'all' | 'talk' | 'friends' | 'episodes' | 'achievements';
const GROUPS: [Group, string, NoticeKind[]][] = [
  ['all', 'Все', []],
  ['talk', 'Общение', ['reply', 'post_comment', 'like', 'post_like']],
  ['friends', 'Друзья', ['follow', 'friend', 'news', 'rec', 'room_invite', 'race']],
  ['episodes', 'Серии', ['episode', 'stale']],
  ['achievements', 'Достижения', ['achievement', 'capsule']],
];

/** У каждого типа свой цвет и значок — чтобы различать с первого взгляда. */
const KIND: Record<NoticeKind, { cls: string; icon: (p: { size?: number }) => React.ReactNode }> = {
  reply: { cls: 'k-reply', icon: (p) => <I.reply {...p} /> },
  post_comment: { cls: 'k-reply', icon: (p) => <I.chat {...p} /> },
  like: { cls: 'k-like', icon: (p) => <I.heartFill {...p} /> },
  post_like: { cls: 'k-like', icon: (p) => <I.heartFill {...p} /> },
  follow: { cls: 'k-follow', icon: (p) => <I.plus {...p} /> },
  friend: { cls: 'k-follow', icon: (p) => <I.users {...p} /> },
  news: { cls: 'k-news', icon: (p) => <I.edit {...p} /> },
  episode: { cls: 'k-episode', icon: (p) => <I.play {...p} /> },
  achievement: { cls: 'k-ach', icon: (p) => <I.trophy {...p} /> },
  stale: { cls: 'k-episode', icon: (p) => <I.clock {...p} /> },
  room_invite: { cls: 'k-follow', icon: (p) => <I.users {...p} /> },
  rec: { cls: 'k-follow', icon: (p) => <I.sparkle {...p} /> },
  race: { cls: 'k-follow', icon: (p) => <I.flame {...p} /> },
  capsule: { cls: 'k-ach', icon: (p) => <I.clock {...p} /> },
};

function text(n: Notice): React.ReactNode {
  switch (n.kind) {
    case 'reply': return 'ответил(а) на твой комментарий';
    case 'post_comment': return 'прокомментировал(а) твою публикацию';
    case 'like': return 'оценил(а) твой комментарий';
    case 'post_like': return 'оценил(а) твою новость';
    case 'follow': return n.state === 'friends' ? 'теперь у тебя в друзьях' : 'хочет добавить тебя в друзья';
    case 'friend': return 'принял(а) твою заявку — вы друзья';
    case 'news': return 'опубликовал(а) новость';
    case 'episode': return <>вышла <b>{n.data.episode}-я серия</b></>;
    case 'achievement': return <>новое достижение: <b>{n.data.achievement?.title}</b></>;
    case 'room_invite': return 'приглашает посмотреть вместе';
    case 'race': return n.data.action === 'invite' ? 'вызывает тебя на гонку по тайтлу' : n.data.action === 'start' ? 'принял(а) вызов — гонка началась!' : n.data.won ? <><b>Ты выиграл гонку!</b> Первым досмотрел тайтл</> : 'первым(ой) досмотрел(а) тайтл — гонка окончена';
    case 'capsule': return <>капсула времени открыта — посмотри, что ты думал в начале</>;
    case 'rec': return <>советует посмотреть{n.data.note ? <> — «{n.data.note}»</> : null}</>;
    case 'stale': return (n.data.count ?? 1) > 1 ? <>и ещё {(n.data.count ?? 1) - 1} — давно без новых серий. <b>Продолжишь?</b></> : <>давно без новых серий. <b>Продолжишь?</b></>;
  }
}
const linkOf = (n: Notice) =>
  n.kind === 'room_invite' && n.data.roomCode ? '/rooms/' + n.data.roomCode : (n.kind === 'race' || n.kind === 'capsule') && n.anime ? '/anime/' + n.anime.url + (n.kind === 'race' ? '#t-race' : '#t-capsule') : n.kind === 'stale' ? '/plan' : n.comment ? discussionHref(n.comment.anime) : n.post ? '/news/' + n.post.id : n.anime ? '/anime/' + n.anime.url : n.kind === 'achievement' ? '/profile' : n.actor ? '/u/' + n.actor.handle : '/notifications';

function dayLabel(t: number) {
  const d = new Date(t * 1000), now = new Date();
  const key = (x: Date) => x.toDateString();
  if (key(d) === key(now)) return 'Сегодня';
  if (key(d) === key(new Date(now.getTime() - 86400000))) return 'Вчера';
  return `${d.getDate()} ${MONTH_GEN[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() + ' года' : ''}`;
}

export default function Notifications() {
  const r = useLoad(() => api.get<Page>('/api/notifications'), []);
  const [busy, setBusy] = useState(false);
  const [group, setGroup] = useState<Group>('all');
  const toast = useToast();
  const confirm = useConfirm();
  useEffect(() => {
    if (r.data?.items.some((x) => !x.seen)) api.post('/api/notifications/seen').then(() => window.dispatchEvent(new Event('nya:counts'))).catch(() => {});
  }, [r.data]);
  const more = async () => {
    if (!r.data?.nextCursor) return;
    setBusy(true);
    try {
      const n = await api.get<Page>('/api/notifications?before=' + r.data.nextCursor);
      r.setData((d) => d && { items: [...d.items, ...n.items], nextCursor: n.nextCursor });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const drop = async (id: number) => {
    r.setData((d) => d && { ...d, items: d.items.filter((x) => x.id !== id) });
    await api.del('/api/notifications/' + id).catch(() => {});
  };
  const clearAll = async () => {
    if (!(await confirm({ title: 'Удалить все уведомления?', text: 'Список очистится полностью.', ok: 'Удалить', danger: true }))) return;
    await api.del('/api/notifications').catch(() => {});
    r.setData(() => ({ items: [], nextCursor: null }));
  };
  const friend = async (n: Notice, accept: boolean) => {
    if (!n.actor) return;
    try {
      await api.post(`/api/social/profiles/${n.actor.handle}/${accept ? 'follow' : 'decline'}`);
      r.setData((d) => d && { ...d, items: accept ? d.items.map((x) => (x.id === n.id ? { ...x, state: 'friends' } : x)) : d.items.filter((x) => x.id !== n.id) });
      window.dispatchEvent(new Event('nya:counts'));
      toast({ text: accept ? `${n.actor.displayName} теперь в друзьях` : 'Заявка отклонена', kind: 'success' });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const items = r.data?.items ?? [];
  const kinds = GROUPS.find((g) => g[0] === group)![2];
  const shown = kinds.length ? items.filter((n) => kinds.includes(n.kind)) : items;
  const unread = items.filter((n) => !n.seen).length;
  const groups: [string, Notice[]][] = [];
  for (const n of shown) {
    const l = dayLabel(n.at);
    const g = groups[groups.length - 1];
    if (g && g[0] === l) g[1].push(n); else groups.push([l, [n]]);
  }
  return (
    <main className="wrap" style={{ maxWidth: 860, paddingBottom: 64 }}>
      <PageHead title="Уведомления" count={unread ? `${unread} новых` : undefined} side={
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn ghost sm" to="/settings#s-notify"><I.gear size={14} />Настроить</Link>
          {items.length ? <button className="btn ghost sm" onClick={clearAll}><I.trash size={14} />Очистить</button> : null}
        </div>
      } />
      <div className="seg" role="tablist" aria-label="Тип уведомлений" style={{ marginBottom: 18 }}>
        {GROUPS.map(([g, label, ks]) => {
          const n = ks.length ? items.filter((x) => ks.includes(x.kind)).length : items.length;
          return <button key={g} role="tab" aria-selected={group === g} onClick={() => setGroup(g)}>{label}{n ? <span className="faint">{n}</span> : null}</button>;
        })}
      </div>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={240} r={14} /> : null}
      {r.data && !shown.length ? <div className="c2-empty"><I.bell size={24} /><b>Пока тихо</b><span>{group === 'all' ? 'Здесь появятся ответы, лайки, заявки в друзья, новые серии и достижения' : 'Таких уведомлений пока нет'}</span></div> : null}
      <div className="col nt-list" style={{ gap: 22 }}>
        {groups.map(([label, list]) => (
          <section key={label} className="col" style={{ gap: 8 }}>
            <h2 className="nt-day">{label}</h2>
            {list.map((n) => {
              const k = KIND[n.kind];
              const link = linkOf(n);
              return (
                <article key={n.id} className={`nt ${k.cls}${n.seen ? '' : ' new'}`}>
                  <Link to={n.actor ? '/u/' + n.actor.handle : link} className="nt-ava" tabIndex={-1} aria-hidden="true">
                    {n.actor ? <Avatar a={n.actor} size={44} /> : n.anime ? <Poster src={n.anime.poster} alt="" style={{ width: 44, height: 44, borderRadius: 12, objectFit: 'cover' }} /> : <span className="nt-sys">{k.icon({ size: 20 })}</span>}
                    {n.actor || n.anime ? <span className="nt-ico">{k.icon({ size: 12 })}</span> : null}
                  </Link>
                  <div className="grow col" style={{ gap: 6, minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 15 }}>
                        {n.actor ? <Link to={'/u/' + n.actor.handle} style={{ fontWeight: 700 }}>{n.actor.displayName}</Link> : null} <span className={n.actor ? 'muted' : 'nt-lead'}>{text(n)}</span>
                        {n.comment ? <>: <Link to={link} className="nt-title">{n.comment.anime.title}</Link></> : null}
                        {n.post && !n.comment ? <>: <Link to={link} className="nt-title">{n.post.title}</Link></> : null}
                        {n.anime && !n.comment ? <>: <Link to={link} className="nt-title">{n.anime.title}</Link></> : null}
                      </span>
                      <span className="faint" style={{ fontSize: 12, marginLeft: 'auto', whiteSpace: 'nowrap' }}>{ago(n.at)}</span>
                    </div>
                    {n.comment ? <Link to={link} className={'nt-quote' + (n.kind === 'reply' ? ' reply' : '')}>{cleanText(n.comment.excerpt)}</Link> : null}
                    {n.kind === 'follow' && n.state === 'pending' ? (
                      <div className="row" style={{ gap: 8 }}>
                        <button className="btn primary sm" onClick={() => friend(n, true)}><I.check size={14} />Принять</button>
                        <button className="btn ghost sm" onClick={() => friend(n, false)}>Отклонить</button>
                      </div>
                    ) : null}
                  </div>
                  {n.kind === 'room_invite' && n.data.roomCode ? <Link className="btn primary sm" to={link}>Войти в комнату</Link> : n.kind === 'reply' ? <Link className="btn ghost sm hide-phone" to={link}>Ответить</Link> : n.kind === 'episode' ? <Link className="btn ghost sm hide-phone" to={link}><I.play size={12} />Открыть</Link> : null}
                  <button className="icon-btn sm ghost nt-x" aria-label="Удалить уведомление" title="Удалить" onClick={() => drop(n.id)}><I.x size={13} /></button>
                  {!n.seen ? <span className="nt-unread" aria-label="Новое" /> : null}
                </article>
              );
            })}
          </section>
        ))}
      </div>
      {r.data?.nextCursor ? <button className="btn ghost" style={{ display: 'block', margin: '16px auto 0' }} aria-busy={busy} onClick={more}>Показать ещё</button> : null}
    </main>
  );
}
