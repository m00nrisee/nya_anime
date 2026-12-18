import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Notice } from '../../shared/community';
import { Avatar } from '../components/Avatar';
import { PageHead } from '../components/layout';
import { ErrorBox, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { ago } from '../lib/format';

type Page = { items: Notice[]; nextCursor: number | null };
const TEXT: Record<Notice['kind'], string> = { reply: 'ответил(а) на твой комментарий', like: 'отметил(а) твой комментарий', follow: 'подписался(ась) на тебя' };

export default function Notifications() {
  const r = useLoad(() => api.get<Page>('/api/notifications'), []);
  const [busy, setBusy] = useState(false);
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
  return (
    <main className="wrap" style={{ maxWidth: 900 }}>
      <PageHead title="Уведомления" />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={240} r={14} /> : null}
      {r.data && !r.data.items.length ? <div className="empty">Здесь появятся ответы на твои комментарии, отметки и новые подписчики</div> : null}
      <div className="col">
        {r.data?.items.map((n) => (
          <div key={n.id} className={'notice' + (n.seen ? '' : ' new')}>
            <Link to={'/u/' + n.actor.handle} tabIndex={-1} aria-hidden="true"><Avatar a={n.actor} size={40} /></Link>
            <div className="grow col" style={{ gap: 4, minWidth: 0 }}>
              <span style={{ fontSize: 14 }}>
                <Link to={'/u/' + n.actor.handle} style={{ fontWeight: 700 }}>{n.actor.displayName}</Link> {TEXT[n.kind]}
                {n.comment ? <> в <Link to={'/anime/' + n.comment.anime.url + '#comments'} style={{ fontWeight: 600 }}>{n.comment.anime.title}</Link></> : null}
              </span>
              {n.comment ? <span className="muted" style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{n.comment.excerpt}</span> : null}
              <span className="faint" style={{ fontSize: 12 }}>{ago(n.at)}</span>
            </div>
          </div>
        ))}
      </div>
      {r.data?.nextCursor ? <button className="btn ghost" style={{ display: 'block', margin: '12px auto 0' }} disabled={busy} onClick={more}>Показать ещё</button> : null}
    </main>
  );
}
