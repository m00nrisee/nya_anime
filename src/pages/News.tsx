import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { NewsPage, NewsPost } from '../../shared/news';
import { NEWS_BODY_MAX, NEWS_TITLE_MAX } from '../../shared/news';
import type { AnimeCard } from '../../shared/types';
import { Avatar } from '../components/Avatar';
import { useConfirm } from '../components/ds';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Modal, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ago, fmtDate, hhmm } from '../lib/format';
import { cleanText } from '../lib/filters';
import '../components/community.css';

/** Лента новостей пользователей: все или только друзья. */
export default function News() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const scope = sp.get('scope') === 'friends' && user ? 'friends' : 'all';
  const r = useLoad(() => api.get<NewsPage>('/api/news' + qs({ friends: scope === 'friends' ? 1 : undefined })), [scope, user?.id]);
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(sp.get('new') === '1');
  const toast = useToast();
  const more = async () => {
    if (!r.data?.nextCursor) return;
    setBusy(true);
    try {
      const n = await api.get<NewsPage>('/api/news' + qs({ friends: scope === 'friends' ? 1 : undefined, before: r.data.nextCursor }));
      r.setData((d) => d && { items: [...d.items, ...n.items], nextCursor: n.nextCursor });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const update = (id: number, x: NewsPost | null) => r.setData((d) => d && { ...d, items: x ? d.items.map((y) => (y.id === id ? x : y)) : d.items.filter((y) => y.id !== id) });
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 880, paddingBottom: 64 }}>
      <PageHead title="Новости" side={user ? <button className="btn primary sm" onClick={() => setWriting(true)}><I.edit size={14} />Написать</button> : <Link className="btn ghost sm" to="/login?next=/news">Войти, чтобы писать</Link>} />
      <div className="seg" role="radiogroup" aria-label="Чьи новости" style={{ alignSelf: 'flex-start' }}>
        <button role="radio" aria-checked={scope === 'all'} onClick={() => setSp({}, { replace: true })}>Все</button>
        <button role="radio" aria-checked={scope === 'friends'} disabled={!user} onClick={() => setSp({ scope: 'friends' }, { replace: true })}><I.users size={13} />Друзья</button>
      </div>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={200} r={18} /> : null}
      {r.data && !r.data.items.length ? (
        <div className="c2-empty"><I.edit size={24} /><b>{scope === 'friends' ? 'Друзья пока ничего не публиковали' : 'Новостей пока нет'}</b><span>Расскажи о премьере сезона, поделись находкой или впечатлением</span></div>
      ) : null}
      <div className="news-list">{r.data?.items.map((n) => <NewsCard key={n.id} n={n} onChange={(x) => update(n.id, x)} />)}</div>
      {r.data?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} aria-busy={busy} onClick={more}>Показать ещё</button> : null}
      {writing ? <NewsEditor onClose={() => { setWriting(false); if (sp.get('new')) setSp({}, { replace: true }); }} onSaved={(p) => { setWriting(false); r.setData((d) => d && { ...d, items: [p, ...d.items] }); toast({ text: 'Новость опубликована', kind: 'success' }); }} /> : null}
    </main>
  );
}

/** Страница одной новости: полный текст. */
export function NewsPostPage() {
  const { id } = useParams();
  const r = useLoad(() => api.get<{ post: NewsPost }>('/api/news/' + id), [id]);
  const nav = useNavigate();
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 800, paddingTop: 20, paddingBottom: 64 }}>
      <Link className="link" to="/news" style={{ alignSelf: 'flex-start' }}><I.left size={13} style={{ verticalAlign: '-2px' }} /> Все новости</Link>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Skeleton h={300} r={18} /> : null}
      {r.data ? <NewsCard n={r.data.post} full onChange={(x) => (x ? r.setData(() => ({ post: x })) : nav('/news'))} /> : null}
    </main>
  );
}

/** Карточка новости: автор, заголовок, текст, тайтл, лайк и меню. */
export function NewsCard({ n, full, onChange }: { n: NewsPost; full?: boolean; onChange: (x: NewsPost | null) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [menu, setMenu] = useState<'main' | 'report' | null>(null);
  const [edit, setEdit] = useState(false);
  const [pop, setPop] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const c = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(null);
    window.addEventListener('mousedown', c);
    return () => window.removeEventListener('mousedown', c);
  }, [menu]);
  const like = async () => {
    if (!user) return toast('Войди, чтобы отмечать новости');
    const prev = { liked: n.liked, likes: n.likes };
    onChange({ ...n, liked: !n.liked, likes: n.likes + (n.liked ? -1 : 1) });
    if (!n.liked) { setPop(true); window.setTimeout(() => setPop(false), 450); }
    try { const r = await api.post<{ liked: boolean; likes: number }>(`/api/news/${n.id}/like`); onChange({ ...n, ...r }); } catch (e: any) { onChange({ ...n, ...prev }); toast({ text: e.message, kind: 'error' }); }
  };
  const remove = async () => {
    setMenu(null);
    if (!(await confirm({ title: n.mine ? 'Удалить новость?' : 'Скрыть новость?', text: n.mine ? 'Её больше никто не увидит.' : 'Её увидят только модераторы.', ok: n.mine ? 'Удалить' : 'Скрыть', danger: true }))) return;
    try { await api.del('/api/news/' + n.id); onChange(null); toast({ text: n.mine ? 'Новость удалена' : 'Новость скрыта', kind: 'success' }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const report = async (reason: string) => {
    setMenu(null);
    try { await api.post(`/api/news/${n.id}/report`, { reason }); toast({ text: 'Жалоба отправлена модератору', kind: 'success' }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const share = async () => {
    setMenu(null);
    try { await navigator.clipboard.writeText(location.origin + '/news/' + n.id); toast({ text: 'Ссылка скопирована', kind: 'success' }); } catch { toast('Не удалось скопировать'); }
  };
  return (
    <article className={'news-card' + (full ? ' full' : '')}>
      <header className="news-head">
        <Link to={'/u/' + n.author.handle} className="row" style={{ gap: 10, minWidth: 0 }}>
          <Avatar a={n.author} size={38} />
          <span className="col" style={{ gap: 1, minWidth: 0 }}><b className="ellipsis">{n.author.displayName}</b><span className="faint" style={{ fontSize: 12 }} title={`${fmtDate(n.createdAt)}, ${hhmm(n.createdAt)}`}>{ago(n.createdAt)}{n.editedAt ? ' · изменено' : ''}</span></span>
        </Link>
        {user ? (
          <div className="c2-menu" ref={ref} style={{ marginLeft: 'auto' }}>
            <button className="c2-act icon" aria-label="Действия с новостью" aria-haspopup="menu" aria-expanded={!!menu} onClick={() => setMenu(menu ? null : 'main')}><I.more size={15} /></button>
            {menu === 'main' ? (
              <div className="pop-menu" role="menu" style={{ left: 'auto', right: 0 }}>
                <button role="menuitem" onClick={share}><I.copy size={15} />Скопировать ссылку</button>
                {n.mine ? <button role="menuitem" onClick={() => { setMenu(null); setEdit(true); }}><I.edit size={15} />Изменить</button> : null}
                {!n.mine ? <button role="menuitem" onClick={() => setMenu('report')}><I.flag size={15} />Пожаловаться</button> : null}
                {n.mine || user.role === 'admin' ? <><hr /><button role="menuitem" className="danger" onClick={remove}><I.trash size={15} />{n.mine ? 'Удалить' : 'Скрыть как модератор'}</button></> : null}
              </div>
            ) : menu === 'report' ? (
              <div className="pop-menu" role="menu" style={{ left: 'auto', right: 0 }}>
                <span className="pop-title">Что не так?</span>
                {([['spam', 'Спам или реклама'], ['offensive', 'Оскорбления'], ['spoiler', 'Спойлеры без предупреждения'], ['other', 'Другое']] as const).map(([k, l]) => <button key={k} role="menuitem" onClick={() => report(k)}>{l}</button>)}
              </div>
            ) : null}
          </div>
        ) : null}
      </header>
      {full ? <h1 className="news-title big">{n.title}</h1> : <Link to={'/news/' + n.id} className="news-title">{n.title}</Link>}
      <p className="news-body">{cleanText(n.body)}{n.truncated && !full ? <> <Link className="link" to={'/news/' + n.id}>Читать полностью</Link></> : null}</p>
      {n.anime ? (
        <Link to={'/anime/' + n.anime.url} className="news-anime">
          <Poster src={n.anime.poster} alt="" style={{ width: 38, borderRadius: 7, flexShrink: 0 }} />
          <span className="col" style={{ gap: 1, minWidth: 0 }}><span className="faint" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>Тайтл</span><b className="ellipsis" style={{ fontSize: 14 }}>{n.anime.title}</b></span>
          <I.right size={15} style={{ marginLeft: 'auto', opacity: 0.6 }} />
        </Link>
      ) : null}
      <footer className="c2-acts" style={{ marginLeft: -8 }}>
        <button className={'c2-act like' + (n.liked ? ' on' : '') + (pop ? ' pop' : '')} onClick={like} aria-pressed={n.liked} disabled={n.mine} aria-label={`Нравится${n.likes ? ', ' + n.likes : ''}`}>
          {n.liked ? <I.heartFill size={15} /> : <I.heart size={15} />}<span>{n.likes || ''}</span>
        </button>
        {!full ? <Link className="c2-act" to={'/news/' + n.id}><I.external size={14} />Открыть</Link> : null}
      </footer>
      {edit ? <NewsEditor post={n} onClose={() => setEdit(false)} onSaved={(p) => { setEdit(false); onChange(p); toast({ text: 'Изменения сохранены', kind: 'success' }); }} /> : null}
    </article>
  );
}

/** Окно новой новости или правки: заголовок, текст и необязательный тайтл. */
function NewsEditor({ post, onClose, onSaved }: { post?: NewsPost; onClose: () => void; onSaved: (p: NewsPost) => void }) {
  const [title, setTitle] = useState(post?.title ?? '');
  const [text, setText] = useState(post?.body ?? '');
  const [anime, setAnime] = useState<{ id: number; title: string; poster: string | null } | null>(post?.anime ?? null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<AnimeCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = window.setTimeout(() => api.get<{ items: AnimeCard[] }>('/api/anime/search' + qs({ q: q.trim(), limit: 5 })).then((r) => setFound(r.items)).catch(() => setFound([])), 250);
    return () => window.clearTimeout(t);
  }, [q]);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = post ? await api.put<{ post: NewsPost }>('/api/news/' + post.id, { title, body: text }) : await api.post<{ post: NewsPost }>('/api/news', { title, body: text, animeId: anime?.id ?? null });
      onSaved(r.post);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal onClose={onClose} label={post ? 'Изменить новость' : 'Новая новость'} title={post ? 'Изменить новость' : 'Новая новость'} size="lg">
      <label className="lbl"><span className="row" style={{ gap: 6 }}>Заголовок<span className="field-count">{title.length} / {NEWS_TITLE_MAX}</span></span>
        <input className="field" value={title} maxLength={NEWS_TITLE_MAX} placeholder="Например: вышел трейлер второго сезона" onChange={(e) => setTitle(e.target.value)} autoFocus />
      </label>
      <label className="lbl"><span className="row" style={{ gap: 6 }}>Текст<span className="field-count">{text.length} / {NEWS_BODY_MAX}</span></span>
        <textarea className="field" rows={6} value={text} maxLength={NEWS_BODY_MAX} placeholder="Подробности. Спойлеры лучше не писать." onChange={(e) => setText(e.target.value)} style={{ minHeight: 160 }} />
      </label>
      {!post ? (
        <div className="set-block">
          <span className="set-label">Тайтл (необязательно)</span>
          {anime ? (
            <div className="news-anime" style={{ cursor: 'default' }}>
              <Poster src={anime.poster} alt="" style={{ width: 38, borderRadius: 7 }} />
              <b className="grow ellipsis" style={{ fontSize: 14 }}>{anime.title}</b>
              <button type="button" className="icon-btn sm ghost" aria-label="Убрать тайтл" onClick={() => setAnime(null)}><I.x size={13} /></button>
            </div>
          ) : (
            <div className="col" style={{ gap: 6 }}>
              <label className="search-inline-field" style={{ width: '100%' }}><I.search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти тайтл" aria-label="Найти тайтл для новости" /></label>
              {found.map((a) => (
                <button key={a.id} type="button" className="news-pick" onClick={() => { setAnime({ id: a.id, title: a.title, poster: a.poster }); setQ(''); }}>
                  <Poster src={a.poster} alt="" style={{ width: 30, borderRadius: 5 }} /><span className="ellipsis">{a.title}</span><span className="faint" style={{ fontSize: 12, marginLeft: 'auto' }}>{a.year}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
      {error ? <div className="notice-err"><I.alert size={16} />{error}</div> : null}
      <div className="row modal-actions">
        <button className="btn ghost" onClick={onClose}>Отмена</button>
        <button className="btn primary" disabled={title.trim().length < 3 || text.trim().length < 10} aria-busy={busy} onClick={save}><I.send size={14} />{post ? 'Сохранить' : 'Опубликовать'}</button>
      </div>
    </Modal>
  );
}
