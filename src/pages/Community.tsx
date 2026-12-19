import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { AnimeDiscussion, Comment } from '../../shared/community';
import type { SocialStats } from '../../shared/social';
import { FeedComment } from '../components/Comments';
import { BadgeShelf } from '../components/Achievements';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import { ago, plural } from '../lib/format';
import { GlobalChat } from './CommunityChat';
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
      {stats.achievements?.unlocked ? <BadgeShelf s={stats.achievements} max={10} size={40} /> : null}
    </div>
  );
}

type Feed = { items: Comment[]; nextCursor: number | null };
type Tab = 'chat' | 'anime' | 'feed';
const TABS: [Tab, string][] = [['chat', 'Общий чат'], ['anime', 'По аниме'], ['feed', 'Лента']];

/** Обсуждения: общий чат, обсуждения по тайтлам и лента свежих комментариев. */
export default function Community() {
  const [sp, setSp] = useSearchParams();
  const tab: Tab = (['chat', 'anime', 'feed'] as const).find((t) => t === sp.get('tab')) ?? 'chat';
  const hot = useLoad(() => api.get<{ items: { id: number; url: string; title: string; n: number }[] }>('/api/community/hot'), []);
  return (
    <main className="wrap" style={{ paddingBottom: 48 }}>
      <PageHead title="Обсуждения" side={<Link className="btn ghost sm" to="/people">Найти людей</Link>} />
      <div className="seg" role="tablist" aria-label="Обсуждения" style={{ alignSelf: 'flex-start', marginBottom: 16 }}>
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setSp(k === 'chat' ? {} : { tab: k }, { replace: true })}>
            {k === 'chat' ? <I.chat size={15} /> : k === 'anime' ? <I.film size={15} /> : <I.list size={15} />}{l}
          </button>
        ))}
      </div>
      <div className="side-layout">
        <section className="col" style={{ minWidth: 0 }}>
          {tab === 'chat' ? <GlobalChat /> : tab === 'anime' ? <AnimeDiscussions /> : <FeedList />}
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

/** Тайтлы с обсуждениями: обложка, сколько комментариев и последняя реплика. */
function AnimeDiscussions() {
  const { user } = useAuth();
  const list = useLoad(() => api.get<{ items: AnimeDiscussion[]; nextCursor: number | null }>('/api/community/anime'), [user?.id]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const more = async () => {
    if (!list.data?.nextCursor) return;
    setBusy(true);
    try {
      const n = await api.get<{ items: AnimeDiscussion[]; nextCursor: number | null }>('/api/community/anime?before=' + list.data.nextCursor);
      list.setData((d) => d && { items: [...d.items, ...n.items], nextCursor: n.nextCursor });
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  if (list.error) return <ErrorBox text={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton h={300} r={14} />;
  if (!list.data.items.length) return <div className="empty">Пока никто не обсуждал тайтлы. Открой любимое аниме и напиши первым.</div>;
  return (
    <>
      <div className="adisc">
        {list.data.items.map((d) => (
          <Link key={d.id} className="adisc-item" to={'/anime/' + d.url + '#comments'}>
            <span className="adisc-poster">{d.poster ? <img src={d.poster} alt="" loading="lazy" /> : <I.film size={22} />}</span>
            <span className="adisc-main">
              <b className="adisc-title">{d.title}</b>
              {d.last ? <span className="adisc-last">{d.last.name ? <b>{d.last.name}: </b> : null}{d.last.text ?? <i>спойлер скрыт</i>}</span> : null}
              <span className="adisc-meta"><I.chat size={13} />{d.comments} {plural(d.comments, 'комментарий', 'комментария', 'комментариев')} · {ago(d.lastAt)}</span>
            </span>
            <I.right size={16} />
          </Link>
        ))}
      </div>
      {list.data.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center', marginTop: 12 }} disabled={busy} onClick={more}>{busy ? 'Загружаю…' : 'Показать ещё'}</button> : null}
    </>
  );
}

/** Лента: свежие комментарии со всего сайта. */
function FeedList() {
  const { user } = useAuth();
  const feed = useLoad(() => api.get<Feed>('/api/community/feed'), [user?.id]);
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
    <>
      {feed.error ? <ErrorBox text={feed.error} retry={feed.reload} /> : null}
      {feed.loading && !feed.data ? <Skeleton h={300} r={14} /> : null}
      {feed.data && !feed.data.items.length ? <div className="empty">Пока тихо. Открой любимый тайтл и начни обсуждение внизу страницы.</div> : null}
      <div className="c2-list feed">{feed.data?.items.map((c) => <FeedComment key={c.id} c={c} />)}</div>
      {feed.data?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center', marginTop: 12 }} disabled={busy} onClick={more}>{busy ? 'Загружаю…' : 'Показать ещё'}</button> : null}
    </>
  );
}
