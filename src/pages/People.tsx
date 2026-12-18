import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SocialIdentity, SocialMe } from '../../shared/social';
import { Avatar } from '../components/Avatar';
import { PageHead, SecHead } from '../components/layout';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import './social.css';

type Dir = { items: (SocialIdentity & { avatar?: string | null })[]; nextCursor?: string | null };

export function PersonCard({ p, note }: { p: SocialIdentity & { avatar?: string | null }; note?: string }) {
  return (
    <Link to={'/u/' + p.handle} className="card lift row social-person">
      <Avatar a={{ displayName: p.displayName, avatar: p.avatar ?? null }} size={44} />
      <span className="grow col" style={{ minWidth: 0, gap: 2 }}>
        <strong style={{ overflowWrap: 'anywhere' }}>{p.displayName}</strong>
        <span className="muted" style={{ fontSize: 13 }}>@{p.handle}{note ? ' · ' + note : ''}</span>
      </span>
    </Link>
  );
}

/** Люди: поиск открытых профилей и мои подписки. */
export default function People() {
  const { user } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const dir = useLoad(() => api.get<Dir>('/api/social/discover?q=' + encodeURIComponent(search)), [search]);
  const mine = useLoad(() => (user ? api.get<SocialMe>('/api/social/me') : Promise.resolve(null)), [user?.id]);
  const [busy, setBusy] = useState(false);
  const more = async () => {
    const after = dir.data?.nextCursor;
    if (!after) return;
    setBusy(true);
    try {
      const r = await api.get<Dir>('/api/social/discover?q=' + encodeURIComponent(search) + '&after=' + encodeURIComponent(after));
      dir.setData((d) => d && { items: [...d.items, ...r.items.filter((x) => !d.items.some((y) => y.handle === x.handle))], nextCursor: r.nextCursor ?? null });
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <main className="wrap col" style={{ gap: 28 }}>
      <PageHead
        title="Люди"
        side={
          <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
            <label className="search-inline"><I.search size={15} /><input value={q} maxLength={40} placeholder="Псевдоним или имя" aria-label="Поиск людей" onChange={(e) => setQ(e.target.value)} /></label>
            <button className="btn ghost sm" disabled={q.trim().length === 1}>Найти</button>
          </form>
        }
      />
      {mine.data && !mine.data.profile?.enabled ? (
        <div className="cmt-box row" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontSize: 14 }}>Создай профиль, чтобы подписываться, писать комментарии и сообщения</span>
          <Link className="btn primary sm" to="/profile">Создать профиль</Link>
        </div>
      ) : null}
      {mine.data?.following.length ? (
        <section className="sec">
          <SecHead title="Мои подписки" count={mine.data.following.length} />
          <div className="social-people">{mine.data.following.map((p) => <PersonCard key={p.handle} p={p} note={p.mutual ? 'взаимно' : undefined} />)}</div>
        </section>
      ) : null}
      <section className="sec">
        <SecHead title={search ? 'Найдено' : 'Все профили'} />
        {dir.error ? <ErrorBox text={dir.error} retry={dir.reload} /> : null}
        {dir.loading && !dir.data ? <Skeleton h={120} r={14} /> : null}
        {dir.data && !dir.data.items.length ? <div className="empty">Никого не нашлось</div> : null}
        <div className="social-people">{dir.data?.items.map((p) => <PersonCard key={p.handle} p={p} />)}</div>
        {dir.data?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} disabled={busy} onClick={more}>{busy ? 'Загружаю…' : 'Показать ещё'}</button> : null}
      </section>
    </main>
  );
}
