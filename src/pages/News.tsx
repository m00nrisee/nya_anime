import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { NewsPage, NewsPost, OfficialTag, PostKind } from '../../shared/news';
import { ARTICLE_MIN, bodyMax, imageKeys, imgToken, imgUrl, KIND_LABEL, NEWS_TITLE_MAX, OFFICIAL_TAGS, POST_IMAGES_MAX, REVIEW_MIN, stripImages } from '../../shared/news';
import { PostBody } from '../components/PostBody';
import { Comments } from '../components/Comments';
import { uploadPostImage } from '../lib/postImage';
import type { AnimeCard } from '../../shared/types';
import { Avatar } from '../components/Avatar';
import { Select, useConfirm } from '../components/ds';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Modal, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api, qs } from '../lib/api';
import { toggleVote, votesOf, type Mark, type Votes } from '../lib/vote';
import { useAuth } from '../lib/auth';
import { ago, fmtDate, hhmm } from '../lib/format';
import { cleanText } from '../lib/filters';
import '../components/community.css';
import type { Poll } from '../../shared/communityPlus';
import { PollBlock, PollDialog, usePolls } from '../components/Poll';

type Tab = 'all' | 'official' | 'review' | 'article' | 'news' | 'friends';
const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
  { key: 'all', label: 'Всё', icon: <I.layers size={13} /> },
  { key: 'official', label: 'Официально', icon: <I.megaphone size={13} /> },
  { key: 'review', label: 'Рецензии', icon: <I.star size={13} /> },
  { key: 'article', label: 'Статьи', icon: <I.pen size={13} /> },
  { key: 'news', label: 'Новости', icon: <I.chat size={13} /> },
  { key: 'friends', label: 'Друзья', icon: <I.users size={13} /> },
];

/** Публикации: официальные новости модерации, рецензии и статьи фанатов, новости пользователей. */
export default function News() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const raw = (sp.get('tab') || (sp.get('scope') === 'friends' ? 'friends' : 'all')) as Tab;
  const tab: Tab = TABS.some((t) => t.key === raw) && (raw !== 'friends' || user) ? raw : 'all';
  const params = (before?: number) => qs({ friends: tab === 'friends' ? 1 : undefined, kind: tab !== 'all' && tab !== 'friends' ? tab : undefined, before });
  const r = useLoad(() => api.get<NewsPage>('/api/news' + params()), [tab, user?.id]);
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(sp.get('new') === '1');
  const toast = useToast();
  const more = async () => {
    if (!r.data?.nextCursor) return;
    setBusy(true);
    try {
      const n = await api.get<NewsPage>('/api/news' + params(r.data.nextCursor));
      r.setData((d) => d && { items: [...d.items, ...n.items], nextCursor: n.nextCursor });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const [polls, setPoll] = usePolls('news', (r.data?.items ?? []).map((n) => n.id));
  const update = (id: number, x: NewsPost | null) => r.setData((d) => d && { ...d, items: x ? d.items.map((y) => (y.id === id ? x : y)) : d.items.filter((y) => y.id !== id) });
  const startKind: PostKind = tab === 'review' || tab === 'article' ? tab : tab === 'official' && user?.role === 'admin' ? 'official' : 'news';
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 880, paddingBottom: 64 }}>
      <PageHead title="Публикации" side={user ? <button className="btn primary sm" onClick={() => setWriting(true)}><I.edit size={14} />Написать</button> : <Link className="btn ghost sm" to="/login?next=/news">Войти, чтобы писать</Link>} />
      <div className="seg" role="tablist" aria-label="Что показать" style={{ alignSelf: 'flex-start', maxWidth: '100%', overflowX: 'auto' }}>
        {TABS.filter((t) => t.key !== 'friends' || user).map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setSp(t.key === 'all' ? {} : { tab: t.key }, { replace: true })}>{t.icon}{t.label}</button>
        ))}
      </div>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={200} r={18} /> : null}
      {r.data && !r.data.items.length ? (
        <div className="c2-empty"><I.edit size={24} /><b>{tab === 'friends' ? 'Друзья пока ничего не публиковали' : tab === 'official' ? 'Официальных новостей пока нет' : tab === 'review' ? 'Рецензий пока нет' : tab === 'article' ? 'Статей пока нет' : 'Публикаций пока нет'}</b><span>{tab === 'review' ? 'Напиши первую — со страницы любимого тайтла или здесь' : 'Расскажи о премьере сезона, поделись находкой или впечатлением'}</span></div>
      ) : null}
      <div className="news-list">{r.data?.items.map((n) => <NewsCard key={n.id} n={n} poll={polls[n.id] ?? null} onPoll={(p) => setPoll(n.id, p)} onChange={(x) => update(n.id, x)} />)}</div>
      {r.data?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} aria-busy={busy} onClick={more}>Показать ещё</button> : null}
      {writing ? <NewsEditor kind={startKind} onClose={() => { setWriting(false); if (sp.get('new')) setSp({}, { replace: true }); }} onSaved={(p) => { setWriting(false); r.setData((d) => d && { ...d, items: [p, ...d.items] }); toast({ text: 'Опубликовано', kind: 'success' }); }} /> : null}
    </main>
  );
}

/** Страница одной новости: полный текст. */
export function NewsPostPage() {
  const { id } = useParams();
  const r = useLoad(() => api.get<{ post: NewsPost }>('/api/news/' + id), [id]);
  const nav = useNavigate();
  const [polls, setPoll] = usePolls('news', id && /^\d+$/.test(id) ? [Number(id)] : []);
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 800, paddingTop: 20, paddingBottom: 64 }}>
      <Link className="link" to="/news" style={{ alignSelf: 'flex-start' }}><I.left size={13} style={{ verticalAlign: '-2px' }} /> Все публикации</Link>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Skeleton h={300} r={18} /> : null}
      {r.data ? <NewsCard n={r.data.post} full poll={polls[r.data.post.id] ?? null} onPoll={(p) => setPoll(r.data!.post.id, p)} onChange={(x) => (x ? r.setData(() => ({ post: x })) : nav('/news'))} /> : null}
      {r.data ? <Comments key={r.data.post.id} postId={r.data.post.id} /> : null}
    </main>
  );
}

/** Карточка новости: автор, заголовок, текст, тайтл, лайк и меню. */
export function NewsCard({ n, full, onChange, poll, onPoll }: { n: NewsPost; full?: boolean; onChange: (x: NewsPost | null) => void; poll?: Poll | null; onPoll?: (p: Poll) => void }) {
  const [pollEdit, setPollEdit] = useState(false);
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
  const vote = async (mark: Mark) => {
    if (!user) return toast('Войди, чтобы отмечать публикации');
    const prev = votesOf(n);
    onChange({ ...n, ...toggleVote(prev, mark) });
    if (mark === 'like' && !n.liked) { setPop(true); window.setTimeout(() => setPop(false), 450); }
    try { const r = await api.post<Votes>(`/api/news/${n.id}/${mark}`); onChange({ ...n, ...r }); } catch (e: any) { onChange({ ...n, ...prev }); toast({ text: e.message, kind: 'error' }); }
  };
  const official = n.kind === 'official';
  const canEdit = n.mine || (official && user?.role === 'admin');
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
    <article className={'news-card k-' + n.kind + (full ? ' full' : '')}>
      <header className="news-head">
        {official ? (
          <span className="row" style={{ gap: 10, minWidth: 0 }}>
            <span className="news-official-ava" aria-hidden="true"><I.megaphone size={18} /></span>
            <span className="col" style={{ gap: 1, minWidth: 0 }}><b className="ellipsis">{n.author.displayName} <I.shield size={13} style={{ verticalAlign: '-2px', color: 'var(--accent-soft)' }} /></b><span className="faint" style={{ fontSize: 12 }} title={`${fmtDate(n.createdAt)}, ${hhmm(n.createdAt)}`}>{ago(n.createdAt)}{n.editedAt ? ' · изменено' : ''}</span></span>
          </span>
        ) : (
          <Link to={'/u/' + n.author.handle} className="row" style={{ gap: 10, minWidth: 0 }}>
            <Avatar a={n.author} size={38} />
            <span className="col" style={{ gap: 1, minWidth: 0 }}><b className="ellipsis">{n.author.displayName}</b><span className="faint" style={{ fontSize: 12 }} title={`${fmtDate(n.createdAt)}, ${hhmm(n.createdAt)}`}>{ago(n.createdAt)}{n.editedAt ? ' · изменено' : ''}</span></span>
          </Link>
        )}
        <span className={'news-kind k-' + n.kind}>{official && n.tag ? OFFICIAL_TAGS[n.tag] : KIND_LABEL[n.kind]}</span>
        {user ? (
          <div className="c2-menu" ref={ref}>
            <button className="c2-act icon" aria-label="Действия с новостью" aria-haspopup="menu" aria-expanded={!!menu} onClick={() => setMenu(menu ? null : 'main')}><I.more size={15} /></button>
            {menu === 'main' ? (
              <div className="pop-menu" role="menu" style={{ left: 'auto', right: 0 }}>
                <button role="menuitem" onClick={share}><I.copy size={15} />Скопировать ссылку</button>
                {canEdit ? <button role="menuitem" onClick={() => { setMenu(null); setEdit(true); }}><I.edit size={15} />Изменить</button> : null}
                {n.mine && onPoll && (n.kind === 'news' || n.kind === 'official') && (!poll || !poll.total) ? <button role="menuitem" onClick={() => { setMenu(null); setPollEdit(true); }}><I.chart size={15} />{poll ? 'Изменить опрос' : 'Добавить опрос'}</button> : null}
                {!n.mine && !official ? <button role="menuitem" onClick={() => setMenu('report')}><I.flag size={15} />Пожаловаться</button> : null}
                {n.mine || user.role === 'admin' ? <><hr /><button role="menuitem" className="danger" onClick={remove}><I.trash size={15} />{n.mine || official ? 'Удалить' : 'Скрыть как модератор'}</button></> : null}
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
      {n.cover ? (full
        ? <div className="news-cover big"><img src={n.cover} alt="" decoding="async" /></div>
        : <Link to={'/news/' + n.id} className="news-cover" tabIndex={-1} aria-hidden="true"><img src={n.cover} alt="" loading="lazy" decoding="async" /></Link>) : null}
      <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div className="grow" style={{ minWidth: 0 }}>{full ? <h1 className="news-title big">{n.title}</h1> : <Link to={'/news/' + n.id} className="news-title">{n.title}</Link>}</div>
        {n.kind === 'review' && n.score ? <span className={'rv-score ' + (n.score >= 8 ? 'hi' : n.score >= 6 ? 'mid' : 'lo')} aria-label={'Оценка автора: ' + n.score}><b>{n.score}</b><small>/10</small></span> : null}
      </div>
      {full ? <PostBody body={n.body} title={n.title} /> : <p className="news-body">{cleanText(n.body)}{n.truncated ? <> <Link className="link" to={'/news/' + n.id}>Читать полностью</Link></> : null}</p>}
      {poll && onPoll ? <PollBlock poll={poll} onChange={onPoll} /> : null}
      {n.anime ? (
        <Link to={'/anime/' + n.anime.url} className="news-anime">
          <Poster src={n.anime.poster} alt="" style={{ width: 38, borderRadius: 7, flexShrink: 0 }} />
          <span className="col" style={{ gap: 1, minWidth: 0 }}><span className="faint" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>Тайтл</span><b className="ellipsis" style={{ fontSize: 14 }}>{n.anime.title}</b></span>
          <I.right size={15} style={{ marginLeft: 'auto', opacity: 0.6 }} />
        </Link>
      ) : null}
      <footer className="c2-acts" style={{ marginLeft: -8 }}>
        {/* У официальных новостей отметок нет — только у публикаций пользователей */}
        {!official ? <>
          <button className={'c2-act like' + (n.liked ? ' on' : '') + (pop ? ' pop' : '')} onClick={() => vote('like')} aria-pressed={n.liked} disabled={n.mine} aria-label={`Нравится${n.likes ? ', ' + n.likes : ''}`}>
            {n.liked ? <I.heartFill size={15} /> : <I.heart size={15} />}<span>{n.likes || ''}</span>
          </button>
          <button className={'c2-act dislike' + (n.disliked ? ' on' : '')} onClick={() => vote('dislike')} aria-pressed={n.disliked} disabled={n.mine} aria-label={`Не нравится${n.dislikes ? ', ' + n.dislikes : ''}`} title="Не нравится">
            {n.disliked ? <I.heartCrackFill size={15} /> : <I.heartCrack size={15} />}<span>{n.dislikes || ''}</span>
          </button>
        </> : null}
        {full ? <a className="c2-act" href="#comments" onClick={(e) => { e.preventDefault(); document.getElementById('comments')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} aria-label={`Комментарии${n.comments ? ', ' + n.comments : ''}`}><I.chat size={15} /><span>{n.comments || ''}</span></a>
          : <Link className="c2-act" to={'/news/' + n.id + '#comments'} aria-label={`Комментарии${n.comments ? ', ' + n.comments : ''}`} title="Комментарии"><I.chat size={15} /><span>{n.comments || ''}</span></Link>}
        {!full ? <Link className="c2-act" to={'/news/' + n.id}><I.external size={14} />Открыть</Link> : null}
      </footer>
      {pollEdit && onPoll ? <PollDialog postId={n.id} onClose={() => setPollEdit(false)} onSaved={(p) => { setPollEdit(false); onPoll(p); }} /> : null}
      {edit ? <NewsEditor post={n} kind={n.kind} onClose={() => setEdit(false)} onSaved={(p) => { setEdit(false); onChange(p); toast({ text: 'Изменения сохранены', kind: 'success' }); }} /> : null}
    </article>
  );
}

/** Окно публикации или правки: вид (новость, рецензия, статья, официально), заголовок, текст, тайтл, оценка. */
export function NewsEditor({ post, kind: startKind = 'news', anime: startAnime, onClose, onSaved }: { post?: NewsPost; kind?: PostKind; anime?: { id: number; title: string; poster: string | null } | null; onClose: () => void; onSaved: (p: NewsPost) => void }) {
  const { user } = useAuth();
  const [kind, setKind] = useState<PostKind>(post?.kind ?? startKind);
  const [title, setTitle] = useState(post?.title ?? '');
  const [text, setText] = useState(post?.body ?? '');
  const [cover, setCover] = useState<string | null>(post?.ownCover ? post.cover : null);
  const [uploading, setUploading] = useState<'cover' | 'inline' | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const inlineInput = useRef<HTMLInputElement>(null);
  const inline = imageKeys(text);
  const pickCover = async (f: File | undefined) => {
    if (!f) return;
    setUploading('cover'); setError('');
    try { setCover((await uploadPostImage(f)).url); } catch (e: any) { setError(e.message); } finally { setUploading(null); }
  };
  /** Вставляет картинку отдельной строкой туда, где стоит курсор. */
  const insertImage = async (f: File | undefined) => {
    if (!f) return;
    if (inline.length >= POST_IMAGES_MAX) { setError(`Не больше ${POST_IMAGES_MAX} картинок в одной публикации`); return; }
    setUploading('inline'); setError('');
    try {
      const im = await uploadPostImage(f);
      const el = area.current;
      setText((t) => {
        const at = el ? el.selectionEnd : t.length;
        const before = t.slice(0, at), after = t.slice(at);
        const tok = (before && !before.endsWith('\n') ? '\n' : '') + imgToken(im.key) + (after.startsWith('\n') ? '' : '\n');
        return before + tok + after;
      });
    } catch (e: any) { setError(e.message); } finally { setUploading(null); }
  };
  const removeImage = (key: string) => setText((t) => t.replace(new RegExp('\\n?\\[img:' + key + '\\]\\n?', 'g'), '\n').replace(/\n{3,}/g, '\n\n'));
  const onPaste = (e: React.ClipboardEvent) => {
    const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); void insertImage(f); }
  };
  const [score, setScore] = useState<number | null>(post?.score ?? null);
  const [tag, setTag] = useState<OfficialTag>(post?.tag ?? 'feature');
  const [anime, setAnime] = useState<{ id: number; title: string; poster: string | null } | null>(post?.anime ?? startAnime ?? null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<AnimeCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = window.setTimeout(() => api.get<{ items: AnimeCard[] }>('/api/anime/search' + qs({ q: q.trim(), limit: 5 })).then((r) => setFound(r.items)).catch(() => setFound([])), 250);
    return () => window.clearTimeout(t);
  }, [q]);
  const max = bodyMax(kind);
  const min = kind === 'review' ? REVIEW_MIN : kind === 'article' ? ARTICLE_MIN : 10;
  const textLen = stripImages(text).length;
  const ready = !uploading && title.trim().length >= 3 && textLen >= min && (kind !== 'review' || (score && anime));
  const KINDS: PostKind[] = user?.role === 'admin' ? ['news', 'review', 'article', 'official'] : ['news', 'review', 'article'];
  const HINT: Record<PostKind, string> = {
    news: 'Короткая новость: премьера, трейлер, находка. Спойлеры лучше не писать.',
    review: `Рецензия на конкретный тайтл с твоей оценкой. От ${REVIEW_MIN} символов — расскажи, что зацепило и что нет.`,
    article: `Статья: разбор, подборка, теория, гайд. От ${ARTICLE_MIN} символов.`,
    official: 'Официальная новость от имени сайта: видна всем, выделена в ленте и на главной.',
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = post
        ? await api.put<{ post: NewsPost }>('/api/news/' + post.id, { title, body: text, score, tag, cover })
        : await api.post<{ post: NewsPost }>('/api/news', { kind, title, body: text, animeId: anime?.id ?? null, score: kind === 'review' ? score : undefined, tag: kind === 'official' ? tag : undefined, cover });
      onSaved(r.post);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const heading = post ? 'Изменить: ' + KIND_LABEL[kind].toLowerCase() : 'Новая публикация';
  return (
    <Modal onClose={onClose} label={heading} title={heading} size="lg">
      {!post ? (
        <div className="kind-pick" role="radiogroup" aria-label="Вид публикации">
          {KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={'k-' + k} onClick={() => setKind(k)}>
              {k === 'news' ? <I.chat size={16} /> : k === 'review' ? <I.star size={16} /> : k === 'article' ? <I.pen size={16} /> : <I.megaphone size={16} />}
              <b>{KIND_LABEL[k]}</b>
            </button>
          ))}
        </div>
      ) : null}
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{HINT[kind]}</p>
      {kind === 'official' ? (
        <label className="lbl">Метка
          <Select<OfficialTag> label="Метка официальной новости" value={tag} block onChange={setTag} options={(Object.keys(OFFICIAL_TAGS) as OfficialTag[]).map((k) => ({ value: k, label: OFFICIAL_TAGS[k] }))} />
        </label>
      ) : null}
      <div className="set-block">
        <span className="set-label">Обложка <span className="faint" style={{ fontWeight: 500 }}>— необязательно, видна в ленте и вверху публикации</span></span>
        <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => { void pickCover(e.target.files?.[0]); e.target.value = ''; }} />
        {cover ? (
          <div className="ed-cover">
            <img src={cover} alt="Обложка публикации" />
            <div className="ed-cover-acts">
              <button type="button" className="btn sm" onClick={() => coverInput.current?.click()} disabled={!!uploading}><I.refresh size={13} />Заменить</button>
              <button type="button" className="btn sm" onClick={() => setCover(null)}><I.trash size={13} />Убрать</button>
            </div>
          </div>
        ) : (
          <button type="button" className="ed-cover-drop" aria-busy={uploading === 'cover'} disabled={!!uploading} onClick={() => coverInput.current?.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pickCover(e.dataTransfer.files[0]); }}>
            <I.image size={22} /><b>{uploading === 'cover' ? 'Загружаем…' : 'Добавить обложку'}</b><span className="faint">Перетащи картинку сюда или нажми. Лучше всего — широкая, 16:9</span>
          </button>
        )}
      </div>
      <label className="lbl"><span className="row" style={{ gap: 6 }}>Заголовок<span className="field-count">{title.length} / {NEWS_TITLE_MAX}</span></span>
        <input className="field" value={title} maxLength={NEWS_TITLE_MAX} placeholder={kind === 'review' ? 'Например: тихая история, которая не отпускает' : kind === 'official' ? 'Например: фильтры каталога теперь в окнах' : 'Например: вышел трейлер второго сезона'} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </label>
      {kind === 'review' ? (
        <div className="set-block">
          <span className="set-label">Твоя оценка</span>
          <div className="score-pick" role="radiogroup" aria-label="Оценка от 1 до 10">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => <button key={v} type="button" role="radio" aria-checked={score === v} className={v >= 8 ? 'hi' : v >= 6 ? 'mid' : 'lo'} onClick={() => setScore(v)}>{v}</button>)}
          </div>
        </div>
      ) : null}
      <label className="lbl"><span className="row" style={{ gap: 6 }}>Текст<span className={'field-count' + (textLen < min ? ' warn' : '')}>{textLen < min ? `ещё ${min - textLen}` : `${text.length} / ${max}`}</span></span>
        <textarea ref={area} onPaste={onPaste} className="field" rows={kind === 'news' ? 6 : 12} value={text} maxLength={max} placeholder={kind === 'review' ? 'Сюжет, персонажи, рисовка, музыка — что понравилось и что нет. Спойлеры лучше не писать.' : 'Подробности. Спойлеры лучше не писать.'} onChange={(e) => setText(e.target.value)} style={{ minHeight: kind === 'news' ? 160 : 260 }} />
      </label>
      <div className="ed-images">
        <input ref={inlineInput} type="file" accept="image/*" hidden onChange={(e) => { void insertImage(e.target.files?.[0]); e.target.value = ''; }} />
        <button type="button" className="btn ghost sm" aria-busy={uploading === 'inline'} disabled={!!uploading || inline.length >= POST_IMAGES_MAX} onClick={() => inlineInput.current?.click()}><I.image size={14} />Картинка в текст</button>
        <span className="faint ed-images-hint">{inline.length ? `${inline.length} из ${POST_IMAGES_MAX}` : 'Встанет туда, где курсор. Можно вставить из буфера.'}</span>
        {inline.map((k) => (
          <span key={k} className="ed-thumb">
            <img src={imgUrl(k)} alt="" />
            <button type="button" aria-label="Убрать картинку из текста" onClick={() => removeImage(k)}><I.x size={11} /></button>
          </span>
        ))}
      </div>
      {!post && kind !== 'official' ? (
        <div className="set-block">
          <span className="set-label">{kind === 'review' ? 'Тайтл (обязательно)' : 'Тайтл (необязательно)'}</span>
          {anime ? (
            <div className="news-anime" style={{ cursor: 'default' }}>
              <Poster src={anime.poster} alt="" style={{ width: 38, borderRadius: 7 }} />
              <b className="grow ellipsis" style={{ fontSize: 14 }}>{anime.title}</b>
              <button type="button" className="icon-btn sm ghost" aria-label="Убрать тайтл" onClick={() => setAnime(null)}><I.x size={13} /></button>
            </div>
          ) : (
            <div className="col" style={{ gap: 6 }}>
              <label className="search-inline-field" style={{ width: '100%' }}><I.search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти тайтл" aria-label="Найти тайтл для публикации" /></label>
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
        <button className="btn primary" disabled={!ready} aria-busy={busy} onClick={save}><I.send size={14} />{post ? 'Сохранить' : 'Опубликовать'}</button>
      </div>
    </Modal>
  );
}
