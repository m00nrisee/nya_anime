import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Notice } from '../../shared/community';
import { Avatar } from '../components/Avatar';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { ago, MONTH_GEN } from '../lib/format';

type Page = { items: Notice[]; nextCursor: number | null };
type Kind = Notice['kind'];
type Filter = 'all' | Kind;

/** У каждого типа свой цвет, значок и подпись — чтобы различать с первого взгляда. */
const KIND: Record<Kind, { label: string; text: string; icon: (p: { size?: number }) => React.ReactNode }> = {
  reply: { label: 'Ответы', text: 'ответил(а) на твой комментарий', icon: (p) => <I.reply {...p} /> },
  like: { label: 'Лайки', text: 'оценил(а) твой комментарий', icon: (p) => <I.heartFill {...p} /> },
  follow: { label: 'Подписки', text: 'подписался(ась) на тебя', icon: (p) => <I.plus {...p} /> },
};

function dayLabel(t: number) {
  const d = new Date(t * 1000), now = new Date();
  const key = (x: Date) => x.toDateString();
  if (key(d) === key(now)) return 'Сегодня';
  if (key(d) === key(new Date(now.getTime() - 86400000))) return 'Вчера';
  return `${d.getDate()} ${MONTH_GEN[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : ''}`;
}

export default function Notifications() {
  const r = useLoad(() => api.get<Page>('/api/notifications'), []);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const toast = useToast();
  // Открыл страницу — всё прочитано; подсветка новых остаётся до ухода со страницы
  useEffect(() => {
    if (r.data?.items.some((x) => !x.seen)) api.post('/api/notifications/seen').then(() => window.dispatchEvent(new Event('nya:counts'))).catch(() => {});
  }, [r.data]);
  const more = async () => {
    if (!r.data?.nextCursor) return;
    setBusy(true);
    try {
      const n = await api.get<Page>('/api/notifications?before=' + r.data.nextCursor);
      r.setData((d) => d && { items: [...d.items, ...n.items], nextCursor: n.nextCursor });
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const items = r.data?.items ?? [];
  const shown = filter === 'all' ? items : items.filter((n) => n.kind === filter);
  const unread = items.filter((n) => !n.seen).length;
  const groups: [string, Notice[]][] = [];
  for (const n of shown) {
    const l = dayLabel(n.at);
    const g = groups[groups.length - 1];
    if (g && g[0] === l) g[1].push(n); else groups.push([l, [n]]);
  }
  return (
    <main className="wrap" style={{ maxWidth: 860, paddingBottom: 64 }}>
      <PageHead title="Уведомления" count={unread ? `${unread} новых` : undefined} />
      <div className="seg" role="tablist" aria-label="Тип уведомлений" style={{ marginBottom: 18 }}>
        {(['all', 'reply', 'like', 'follow'] as Filter[]).map((f) => {
          const n = f === 'all' ? items.length : items.filter((x) => x.kind === f).length;
          return (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>
              {f !== 'all' ? <span className={'nt-dot k-' + f} aria-hidden="true" /> : null}
              {f === 'all' ? 'Все' : KIND[f].label}
              {n ? <span className="faint">{n}</span> : null}
            </button>
          );
        })}
      </div>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={240} r={14} /> : null}
      {r.data && !shown.length ? <div className="empty">{filter === 'all' ? 'Здесь появятся ответы на твои комментарии, лайки и новые подписчики' : 'Таких уведомлений пока нет'}</div> : null}
      <div className="col" style={{ gap: 22 }}>
        {groups.map(([label, list]) => (
          <section key={label} className="col" style={{ gap: 8 }}>
            <h2 className="nt-day">{label}</h2>
            {list.map((n) => {
              const k = KIND[n.kind];
              const link = n.comment ? '/anime/' + n.comment.anime.url + '#comments' : '/u/' + n.actor.handle;
              return (
                <article key={n.id} className={`nt k-${n.kind}${n.seen ? '' : ' new'}`}>
                  <Link to={'/u/' + n.actor.handle} className="nt-ava" tabIndex={-1} aria-hidden="true">
                    <Avatar a={n.actor} size={44} />
                    <span className="nt-ico">{k.icon({ size: 12 })}</span>
                  </Link>
                  <div className="grow col" style={{ gap: 6, minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 15 }}>
                        <Link to={'/u/' + n.actor.handle} style={{ fontWeight: 700 }}>{n.actor.displayName}</Link> <span className="muted">{k.text}</span>
                        {n.comment ? <> · <Link to={link} className="nt-title">{n.comment.anime.title}</Link></> : null}
                      </span>
                      <span className="faint" style={{ fontSize: 12, marginLeft: 'auto', whiteSpace: 'nowrap' }}>{ago(n.at)}</span>
                    </div>
                    {n.comment ? <Link to={link} className={'nt-quote' + (n.kind === 'reply' ? ' reply' : '')}>{n.comment.excerpt}</Link> : null}
                  </div>
                  {n.kind === 'follow' ? <Link className="btn ghost sm" to={'/u/' + n.actor.handle}>Профиль</Link> : n.kind === 'reply' ? <Link className="btn ghost sm" to={link}>Ответить</Link> : null}
                  {!n.seen ? <span className="nt-unread" aria-label="Новое" /> : null}
                </article>
              );
            })}
          </section>
        ))}
      </div>
      {r.data?.nextCursor ? <button className="btn ghost" style={{ display: 'block', margin: '16px auto 0' }} disabled={busy} onClick={more}>Показать ещё</button> : null}
    </main>
  );
}
