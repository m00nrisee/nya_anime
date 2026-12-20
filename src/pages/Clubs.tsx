import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Club, ClubCard, ClubPost, PollInput } from '../../shared/communityPlus';
import { CLUB_ABOUT_MAX, CLUB_NAME_MAX, CLUB_POST_MAX } from '../../shared/communityPlus';
import { Avatar } from '../components/Avatar';
import { useConfirm } from '../components/ds';
import { PageHead } from '../components/layout';
import { PollBlock, PollFields, pollPayload, pollReady } from '../components/Poll';
import { ErrorBox, I, Modal, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ago, plural } from '../lib/format';
import { cleanText } from '../lib/filters';
import { ComposeExtras, GifChip, MsgBody, withGif } from '../components/Compose';
import type { GifItem } from '../../shared/gif';
import '../components/community.css';

/** Клубы по интересам: список, поиск, «мои». */
export default function Clubs() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'all' | 'mine'>('all');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const r = useLoad(() => api.get<{ items: ClubCard[] }>(`/api/clubs?${tab === 'mine' ? 'mine=1' : ''}${query ? '&q=' + encodeURIComponent(query) : ''}`), [tab, query, user?.id]);
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 960, paddingBottom: 64 }}>
      <PageHead title="Клубы" side={user ? <button className="btn primary sm" onClick={() => setCreating(true)}><I.plus size={14} />Создать клуб</button> : <Link className="btn ghost sm" to="/login?next=/clubs">Войти, чтобы вступать</Link>} />
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        {user ? (
          <div className="seg" role="tablist" aria-label="Какие клубы">
            <button role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>Все</button>
            <button role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}>Мои</button>
          </div>
        ) : null}
        <form className="grow" style={{ minWidth: 200 }} onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
          <input className="field" type="search" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setQuery(''); }} placeholder="Найти клуб: меха, Гибли, сёнэн…" aria-label="Поиск клуба" />
        </form>
      </div>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Skeleton h={200} r={16} /> : null}
      {r.data && !r.data.items.length ? (
        <div className="c2-empty"><I.users size={26} /><b>{tab === 'mine' ? 'Ты пока ни в одном клубе' : query ? 'Ничего не нашлось' : 'Клубов пока нет'}</b><span>Собери людей вокруг любимого жанра, студии или тайтла — создай свой клуб.</span></div>
      ) : null}
      <div className="club-grid">
        {r.data?.items.map((c) => (
          <Link key={c.slug} to={'/clubs/' + c.slug} className="club-card">
            <span className="club-mark" aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span>
            <span className="col" style={{ gap: 4, minWidth: 0 }}>
              <b className="ellipsis">{c.name}</b>
              {c.about ? <span className="club-about">{c.about}</span> : null}
              <span className="faint" style={{ fontSize: 12 }}>{c.members} {plural(c.members, 'участник', 'участника', 'участников')} · {c.posts} {plural(c.posts, 'запись', 'записи', 'записей')}{c.joined ? ' · ты в клубе' : ''}</span>
            </span>
          </Link>
        ))}
      </div>
      {creating ? <ClubEditor onClose={() => setCreating(false)} /> : null}
    </main>
  );
}

function ClubEditor({ club, onClose, onSaved }: { club?: Club; onClose: () => void; onSaved?: () => void }) {
  const [name, setName] = useState(club?.name ?? '');
  const [about, setAbout] = useState(club?.about ?? '');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const nav = useNavigate();
  const save = async () => {
    setBusy(true);
    try {
      if (club) { await api.put('/api/clubs/' + club.slug, { name, about }); onSaved?.(); onClose(); }
      else { const r = await api.post<{ slug: string }>('/api/clubs', { name, about }); nav('/clubs/' + r.slug); }
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Modal onClose={onClose} label="Клуб" title={club ? 'Настройки клуба' : 'Новый клуб'} size="sm">
      <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="col" style={{ gap: 6 }}><span className="faint" style={{ fontSize: 13 }}>Название</span>
          <input className="field" autoFocus value={name} maxLength={CLUB_NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="Например: Любители меха" /></label>
        <label className="col" style={{ gap: 6 }}><span className="faint" style={{ fontSize: 13 }}>О чём клуб</span>
          <textarea className="field" rows={4} value={about} maxLength={CLUB_ABOUT_MAX} onChange={(e) => setAbout(e.target.value)} placeholder="Что обсуждаете, кого ждёте" /></label>
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn ghost sm" onClick={onClose}>Отмена</button>
          <button className="btn primary sm" disabled={name.trim().length < 3} aria-busy={busy}>{club ? 'Сохранить' : 'Создать'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Страница клуба: описание, участники, лента записей с опросами. */
export function ClubPage() {
  const { slug = '' } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const r = useLoad(() => api.get<{ club: Club; admin: boolean }>('/api/clubs/' + slug), [slug, user?.id]);
  const posts = useLoad(() => api.get<{ items: ClubPost[]; nextCursor: number | null; canModerate: boolean }>(`/api/clubs/${slug}/posts`), [slug, user?.id]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = r.data?.club;
  const join = async (on: boolean) => {
    if (!user) return nav('/login?next=/clubs/' + slug);
    setBusy(true);
    try { if (on) await api.post(`/api/clubs/${slug}/join`); else await api.del(`/api/clubs/${slug}/join`); r.reload(); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Удалить клуб?', text: 'Записи и участники клуба пропадут насовсем.', ok: 'Удалить', danger: true }))) return;
    try { await api.del('/api/clubs/' + slug); toast({ text: 'Клуб удалён', kind: 'success' }); nav('/clubs'); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const more = async () => {
    const cur = posts.data?.nextCursor;
    if (!cur) return;
    try { const n = await api.get<{ items: ClubPost[]; nextCursor: number | null; canModerate: boolean }>(`/api/clubs/${slug}/posts?before=${cur}`); posts.setData((d) => d && { ...d, items: [...d.items, ...n.items], nextCursor: n.nextCursor }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  if (r.error) return <main className="wrap col" style={{ paddingTop: 24 }}><ErrorBox text={r.error} retry={r.reload} /><Link className="link" to="/clubs">Все клубы</Link></main>;
  if (!c) return <main className="wrap col" style={{ paddingTop: 24 }}><Skeleton h={240} r={18} /></main>;
  const owner = c.role === 'owner';
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 880, paddingTop: 20, paddingBottom: 64 }}>
      <Link className="link" to="/clubs" style={{ alignSelf: 'flex-start' }}><I.left size={13} style={{ verticalAlign: '-2px' }} /> Все клубы</Link>
      <section className="club-hero card pad">
        <span className="club-mark big" aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span>
        <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
          <h1 className="h2" style={{ margin: 0 }}>{c.name}</h1>
          {c.about ? <p className="club-about full">{cleanText(c.about)}</p> : null}
          <span className="faint" style={{ fontSize: 13 }}>{c.members} {plural(c.members, 'участник', 'участника', 'участников')}{c.owner ? <> · создатель <Link className="link" to={'/u/' + c.owner.handle}>{c.owner.displayName}</Link></> : null}</span>
          {c.recentMembers.length ? <div className="club-faces">{c.recentMembers.map((a) => <Link key={a.handle} to={'/u/' + a.handle} title={a.displayName}><Avatar a={a} size={28} /></Link>)}</div> : null}
        </div>
        <div className="col" style={{ gap: 8, alignItems: 'flex-end' }}>
          {owner ? <button className="btn ghost sm" onClick={() => setEditing(true)}><I.edit size={14} />Настроить</button>
            : c.joined ? <button className="btn ghost sm" aria-busy={busy} onClick={() => join(false)}>Выйти из клуба</button>
              : <button className="btn primary sm" aria-busy={busy} onClick={() => join(true)}><I.plus size={14} />Вступить</button>}
          {owner || r.data?.admin ? <button className="btn ghost sm danger" onClick={remove}><I.trash size={14} />Удалить</button> : null}
        </div>
      </section>
      {c.joined ? <ClubComposer slug={slug} onPosted={posts.reload} /> : user ? <div className="c2-empty" style={{ padding: 16 }}><span>Вступи в клуб, чтобы писать и голосовать в опросах участников.</span></div> : null}
      {posts.error ? <ErrorBox text={posts.error} retry={posts.reload} /> : null}
      {posts.data && !posts.data.items.length ? <div className="c2-empty"><I.chat size={24} /><b>Записей пока нет</b><span>{c.joined ? 'Начни разговор — спроси, что смотрят остальные' : 'Здесь появятся записи участников'}</span></div> : null}
      <div className="col" style={{ gap: 12 }}>
        {posts.data?.items.map((p) => (
          <ClubPostCard key={p.id} p={p} slug={slug} canModerate={posts.data!.canModerate}
            onChange={(x) => posts.setData((d) => d && { ...d, items: x ? d.items.map((y) => (y.id === p.id ? x : y)) : d.items.filter((y) => y.id !== p.id) })} />
        ))}
      </div>
      {posts.data?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} onClick={more}>Показать ещё</button> : null}
      {editing ? <ClubEditor club={c} onClose={() => setEditing(false)} onSaved={r.reload} /> : null}
    </main>
  );
}

function ClubComposer({ slug, onPosted }: { slug: string; onPosted: () => void }) {
  const [text, setText] = useState('');
  const [gif, setGif] = useState<GifItem | null>(null);
  const [poll, setPoll] = useState<PollInput | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const ref = useRef<HTMLTextAreaElement>(null);
  const send = async () => {
    if ((!text.trim() && !gif) || busy) return;
    if (!pollReady(poll)) return toast({ text: 'В опросе нужен вопрос и хотя бы два варианта', kind: 'error' });
    setBusy(true);
    try { await api.post(`/api/clubs/${slug}/posts`, { body: withGif(text, gif), poll: pollPayload(poll) }); setText(''); setGif(null); setPoll(null); onPosted(); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return (
    <form className="c2-editor" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <div className="c2-editor-box">
        <textarea ref={ref} value={text} rows={3} maxLength={CLUB_POST_MAX} placeholder="Написать в клуб" aria-label="Текст записи" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(); }} />
        {gif ? <GifChip gif={gif} onRemove={() => setGif(null)} /> : null}
        {poll ? <PollFields value={poll} onChange={setPoll} /> : null}
        <div className="c2-tools">
          <ComposeExtras inputRef={ref} value={text} onChange={setText} onGif={setGif} />
          {!poll ? <PollFields value={null} onChange={setPoll} /> : null}
          <span className="grow" />
          <button className="btn primary sm" style={{ marginLeft: 'auto' }} disabled={!text.trim() && !gif} aria-busy={busy}><I.send size={14} />Опубликовать</button>
        </div>
      </div>
    </form>
  );
}

function ClubPostCard({ p, slug, canModerate, onChange }: { p: ClubPost; slug: string; canModerate: boolean; onChange: (x: ClubPost | null) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const remove = async () => {
    if (!(await confirm({ title: 'Удалить запись?', ok: 'Удалить', danger: true }))) return;
    try { await api.del(`/api/clubs/${slug}/posts/${p.id}`); onChange(null); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  return (
    <article className="news-card">
      <header className="news-head">
        {p.author ? (
          <Link to={'/u/' + p.author.handle} className="row" style={{ gap: 10, minWidth: 0 }}>
            <Avatar a={p.author} size={34} />
            <span className="col" style={{ gap: 1, minWidth: 0 }}><b className="ellipsis">{p.author.displayName}</b><span className="faint" style={{ fontSize: 12 }}>{ago(p.at)}</span></span>
          </Link>
        ) : <span className="faint">Профиль закрыт · {ago(p.at)}</span>}
        <span className="grow" />
        {p.mine || canModerate ? <button className="c2-act icon" onClick={remove} aria-label="Удалить запись" title="Удалить запись"><I.trash size={15} /></button> : null}
      </header>
      <MsgBody className="news-body" text={p.body} />
      {p.poll ? <PollBlock poll={p.poll} onChange={(poll) => onChange({ ...p, poll })} /> : null}
    </article>
  );
}
