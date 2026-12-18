import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Comment } from '../../shared/community';
import type { SocialStats } from '../../shared/social';
import { FeedComment } from '../components/Comments';
import { PageHead } from '../components/layout';
import { ErrorBox, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import './social.css';

export function SocialStatsPanel({ stats }: { stats: SocialStats }) {
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="social-metrics">
        {([['Завершено', stats.completed], ['Серий', stats.episodes], ['Оценено', stats.rated]] as const).map(([name, n]) => (
          <div key={name}><span className="muted">{name}</span><strong>{n}</strong></div>
        ))}
      </div>
      {stats.achievements.length ? <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{stats.achievements.map((a) => <span key={a} className="chip">{a}</span>)}</div> : null}
    </div>
  );
}

type Feed = { items: Comment[]; nextCursor: number | null };

/** Обсуждения: свежие комментарии по всему сайту и тайтлы, которые обсуждают на неделе. */
export default function Community() {
  const { user } = useAuth();
  const feed = useLoad(() => api.get<Feed>('/api/community/feed'), [user?.id]);
  const hot = useLoad(() => api.get<{ items: { id: number; url: string; title: string; n: number }[] }>('/api/community/hot'), []);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const more = async () => {
    if (!feed.data?.nextCursor) return;
    setBusy(true);
    try {
      const n = await api.get<Feed>('/api/community/feed?before=' + feed.data.nextCursor);
      feed.setData((d) => d && { items: [...d.items, ...n.items], nextCursor: n.nextCursor });
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <main className="wrap">
      <PageHead title="Обсуждения" side={<Link className="btn ghost sm" to="/people">Найти людей</Link>} />
      <div className="side-layout">
        <section className="col" style={{ minWidth: 0 }}>
          {feed.error ? <ErrorBox text={feed.error} retry={feed.reload} /> : null}
          {feed.loading && !feed.data ? <Skeleton h={300} r={14} /> : null}
          {feed.data && !feed.data.items.length ? <div className="empty">Пока тихо. Открой любимый тайтл и начни обсуждение внизу страницы.</div> : null}
          <div className="cmt-list">{feed.data?.items.map((c) => <FeedComment key={c.id} c={c} />)}</div>
          {feed.data?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center', marginTop: 12 }} disabled={busy} onClick={more}>{busy ? 'Загружаю…' : 'Показать ещё'}</button> : null}
        </section>
        <aside className="card col" style={{ padding: 18, gap: 12, position: 'sticky', top: 16 }}>
          <h2 className="h3">Обсуждают на неделе</h2>
          {hot.data && !hot.data.items.length ? <span className="muted" style={{ fontSize: 14 }}>Пока нет</span> : null}
          <ol className="hot-list">
            {hot.data?.items.map((h) => (
              <li key={h.id}><Link to={'/anime/' + h.url + '#comments'}>{h.title}</Link><span className="faint">{h.n}</span></li>
            ))}
          </ol>
        </aside>
      </div>
    </main>
  );
}
