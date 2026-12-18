import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Comment, CommentPage, CommentReason, CommentThread, CommenterState } from '../../shared/community';
import { COMMENT_MAX, COMMENT_REASON_LABEL } from '../../shared/community';
import type { SocialMe } from '../../shared/social';
import { api } from '../lib/api';
import { ago, plural } from '../lib/format';
import { Avatar } from './Avatar';
import { ErrorBox, I, Skeleton, useLoad, useToast } from './ui';

type Sort = 'new' | 'top';

/** Обсуждение тайтла: читать может любой, писать — с открытым профилем. */
export function Comments({ animeId }: { animeId: number }) {
  const [sort, setSort] = useState<Sort>('new');
  const r = useLoad(() => api.get<CommentPage>(`/api/anime/${animeId}/comments?sort=${sort}`), [animeId, sort]);
  const [more, setMore] = useState(false);
  const toast = useToast();
  const page = r.data;
  const add = (c: Comment) => r.setData((d) => d && { ...d, total: d.total + 1, items: [{ ...c, latest: [] }, ...d.items] });
  const loadMore = async () => {
    if (!page?.nextCursor) return;
    setMore(true);
    try {
      const n = await api.get<CommentPage>(`/api/anime/${animeId}/comments?sort=${sort}&cursor=${page.nextCursor}`);
      r.setData((d) => d && { ...d, items: [...d.items, ...n.items.filter((x) => !d.items.some((y) => y.id === x.id))], nextCursor: n.nextCursor });
    } catch (e: any) { toast(e.message); } finally { setMore(false); }
  };
  return (
    <section className="sec" id="comments" aria-label="Обсуждение">
      <div className="sec-head">
        <h2>Обсуждение</h2>
        {page ? <span className="muted" style={{ fontSize: 14 }}>{page.total}</span> : null}
        <div className="side">
          <div className="seg" role="radiogroup" aria-label="Порядок">
            <button role="radio" aria-checked={sort === 'new'} onClick={() => setSort('new')}>Новые</button>
            <button role="radio" aria-checked={sort === 'top'} onClick={() => setSort('top')}>Популярные</button>
          </div>
        </div>
      </div>
      <div style={{ maxWidth: 860 }} className="col">
        {page ? <Composer me={page.me} animeId={animeId} onPosted={add} onProfile={r.reload} /> : null}
        {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
        {r.loading && !page ? <Skeleton h={160} r={14} /> : null}
        {page && !page.items.length ? <p className="muted" style={{ margin: '16px 0 0', fontSize: 14 }}>Пока никто не написал. Будь первым.</p> : null}
        <div className="cmt-list" style={{ marginTop: 8 }}>
          {page?.items.map((c) => (
            <Thread key={c.id} c={c} me={page.me} animeId={animeId} onChange={(x) => r.setData((d) => d && { ...d, items: d.items.map((y) => (y.id === x.id ? x : y)) })} />
          ))}
        </div>
        {page?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center', marginTop: 12 }} disabled={more} onClick={loadMore}>{more ? 'Загружаю…' : 'Показать ещё'}</button> : null}
      </div>
    </section>
  );
}

function Composer({ me, animeId, onPosted, onProfile, parentId, onCancel, autoFocus }: { me: CommenterState; animeId: number; onPosted: (c: Comment) => void; onProfile: () => void; parentId?: number; onCancel?: () => void; autoFocus?: boolean }) {
  if (me.state === 'guest') return (
    <div className="cmt-box row" style={{ justifyContent: 'space-between' }}>
      <span className="muted" style={{ fontSize: 14 }}>Войди, чтобы писать в обсуждении</span>
      <Link className="btn primary sm" to={'/login?next=' + encodeURIComponent(location.pathname + '#comments')}>Войти</Link>
    </div>
  );
  if (me.state === 'moderated') return <div className="cmt-box muted" style={{ fontSize: 14 }}>Профиль скрыт модератором: писать комментарии нельзя.</div>;
  if (me.state !== 'ok') return <QuickProfile disabled={me.state === 'disabled'} onDone={onProfile} />;
  return <Editor animeId={animeId} parentId={parentId} onPosted={onPosted} onCancel={onCancel} autoFocus={autoFocus} author={me.author} />;
}

function Editor({ animeId, parentId, onPosted, onCancel, autoFocus, author, edit }: { animeId: number; parentId?: number; onPosted: (c: Comment) => void; onCancel?: () => void; autoFocus?: boolean; author?: CommenterState['author']; edit?: Comment }) {
  const [text, setText] = useState(edit?.body ?? '');
  const [spoiler, setSpoiler] = useState(edit?.spoiler ?? false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = edit
        ? await api.put<{ comment: Comment }>(`/api/comments/${edit.id}`, { body: text, spoiler })
        : await api.post<{ comment: Comment }>(`/api/anime/${animeId}/comments`, { body: text, spoiler, parentId });
      onPosted(r.comment);
      setText('');
      setSpoiler(false);
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <form className="cmt-box" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
        {author && !edit ? <Avatar a={author} size={32} /> : null}
        <textarea ref={ref} className="field grow" value={text} maxLength={COMMENT_MAX} placeholder={parentId ? 'Твой ответ' : 'Что думаешь о тайтле?'} aria-label="Текст комментария"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(); }} />
      </div>
      <div className="cmt-tools">
        <label className="row" style={{ gap: 6, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
          <input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />Спойлер
        </label>
        {text.length > COMMENT_MAX - 200 ? <span className="faint" style={{ fontSize: 12 }}>{text.length}/{COMMENT_MAX}</span> : null}
        <span className="grow" />
        {onCancel ? <button type="button" className="btn ghost sm" onClick={onCancel}>Отмена</button> : null}
        <button className="btn primary sm" disabled={busy || !text.trim()}>{busy ? 'Отправляю…' : edit ? 'Сохранить' : 'Отправить'}</button>
      </div>
    </form>
  );
}

/** Профиль прямо из обсуждения: псевдоним и имя, без перехода в настройки. */
export function QuickProfile({ disabled, onDone }: { disabled: boolean; onDone: () => void }) {
  const me = useLoad(() => api.get<SocialMe>('/api/social/me'), []);
  const [handle, setHandle] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (me.data?.profile) { setHandle(me.data.profile.handle); setName(me.data.profile.displayName); } }, [me.data]);
  const save = async () => {
    setBusy(true);
    try {
      const p = me.data?.profile;
      await api.put('/api/social/me', { handle, displayName: name, enabled: true, showStats: p?.showStats ?? true, compareTaste: p?.compareTaste ?? false });
      toast('Профиль открыт');
      window.dispatchEvent(new Event('nya:counts'));
      onDone();
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <form className="cmt-box" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <strong style={{ fontSize: 14 }}>{disabled ? 'Твой профиль закрыт. Открой его, чтобы писать' : 'Выбери псевдоним, чтобы писать'}</strong>
      <div className="row" style={{ gap: 8 }}>
        <input className="field" placeholder="Псевдоним, латиницей" aria-label="Псевдоним" required minLength={3} maxLength={24} pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{2,23}" value={handle} onChange={(e) => setHandle(e.target.value)} />
        <input className="field" placeholder="Имя на сайте" aria-label="Имя" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary sm" disabled={busy}>{disabled ? 'Открыть' : 'Создать'}</button>
      </div>
      <span className="faint" style={{ fontSize: 12 }}>Логин, Telegram и личные оценки не показываются. <Link className="link" style={{ fontSize: 12 }} to="/profile">Все настройки профиля</Link></span>
    </form>
  );
}

function Thread({ c, me, animeId, onChange }: { c: CommentThread; me: CommenterState; animeId: number; onChange: (c: CommentThread) => void }) {
  const [replying, setReplying] = useState<Comment | null>(null);
  const [all, setAll] = useState<Comment[] | null>(null);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const replies = all ?? c.latest;
  const hidden = c.replies - replies.length;
  const loadAll = async () => {
    setLoading(true);
    try { setAll((await api.get<{ items: Comment[] }>(`/api/comments/${c.id}/replies`)).items); } catch (e: any) { toast(e.message); } finally { setLoading(false); }
  };
  const setReply = (x: Comment) => {
    if (all) setAll(all.map((y) => (y.id === x.id ? x : y)));
    else onChange({ ...c, latest: c.latest.map((y) => (y.id === x.id ? x : y)) });
  };
  return (
    <CommentView c={c} me={me} onChange={(x) => onChange({ ...c, ...x })} onReply={() => setReplying(c)}>
      {replies.length || hidden > 0 || replying ? (
        <div className="cmt-replies">
          {hidden > 0 ? <button className="cmt-act" disabled={loading} onClick={loadAll}>{loading ? 'Загружаю…' : `Показать ещё ${hidden} ${plural(hidden, 'ответ', 'ответа', 'ответов')}`}</button> : null}
          {replies.map((x) => <CommentView key={x.id} c={x} me={me} small onChange={setReply} onReply={() => setReplying(x)} />)}
          {replying ? (
            <div style={{ paddingTop: 10 }}>
              <Composer me={me} animeId={animeId} parentId={replying.id} autoFocus onCancel={() => setReplying(null)} onProfile={() => location.reload()}
                onPosted={(x) => { setReplying(null); if (all) setAll([...all, x]); else onChange({ ...c, replies: c.replies + 1, latest: [...c.latest, x] }); }} />
            </div>
          ) : null}
        </div>
      ) : null}
    </CommentView>
  );
}

function CommentView({ c, me, small, onChange, onReply, children }: { c: Comment; me: CommenterState; small?: boolean; onChange: (c: Comment) => void; onReply: () => void; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [menu, setMenu] = useState<'main' | 'report' | null>(null);
  const toast = useToast();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);
  const logged = me.state !== 'guest';
  const like = async () => {
    if (!logged) return toast('Войди, чтобы отмечать комментарии');
    try { const r = await api.post<{ liked: boolean; likes: number }>(`/api/comments/${c.id}/like`); onChange({ ...c, ...r }); } catch (e: any) { toast(e.message); }
  };
  const remove = async () => {
    if (!confirm(c.mine ? 'Удалить комментарий?' : 'Скрыть комментарий как модератор?')) return;
    try { await api.del(`/api/comments/${c.id}`); onChange({ ...c, state: c.mine ? 'deleted' : 'hidden', body: c.mine ? '' : c.body }); } catch (e: any) { toast(e.message); }
  };
  const report = async (reason: CommentReason) => {
    setMenu(null);
    try { await api.post(`/api/comments/${c.id}/report`, { reason }); toast('Жалоба отправлена модератору'); } catch (e: any) { toast(e.message); }
  };
  const gone = c.state === 'deleted' || (c.state === 'hidden' && !c.body);
  const blur = c.spoiler && !reveal && !c.mine;
  return (
    <article className="cmt" aria-label={'Комментарий ' + (c.author?.displayName ?? '')}>
      {c.author ? <Link to={'/u/' + c.author.handle} tabIndex={-1} aria-hidden="true"><Avatar a={c.author} size={small ? 32 : 40} /></Link> : <Avatar a={null} size={small ? 32 : 40} />}
      <div style={{ minWidth: 0 }}>
        <div className="cmt-head">
          {c.author ? <Link className="name" to={'/u/' + c.author.handle}>{c.author.displayName}</Link> : <span className="name faint">Профиль закрыт</span>}
          {c.replyTo ? <span className="faint">ответ {c.replyTo.displayName}</span> : null}
          <span className="when">{ago(c.createdAt)}{c.editedAt ? ' · изменён' : ''}</span>
          {c.spoiler && !gone ? <span className="tag-spoiler">спойлер</span> : null}
          {c.state === 'hidden' && c.body ? <span className="tag-spoiler">скрыт модератором</span> : null}
        </div>
        {edit ? (
          <div style={{ marginTop: 8 }}><Editor animeId={0} edit={c} onCancel={() => setEdit(false)} onPosted={(x) => { setEdit(false); onChange({ ...c, ...x }); }} autoFocus /></div>
        ) : gone ? (
          <p className="cmt-body gone">{c.state === 'deleted' ? 'Комментарий удалён автором' : 'Комментарий скрыт модератором'}</p>
        ) : (
          <p className={'cmt-body' + (blur ? ' cmt-spoiler' : '')} onClick={() => blur && setReveal(true)} title={blur ? 'Нажми, чтобы прочитать спойлер' : undefined}>
            {c.body.length > 700 && !open ? <>{c.body.slice(0, 600)}… <button className="link" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>Читать дальше</button></> : c.body}
          </p>
        )}
        {!gone && !edit ? (
          <div className="cmt-acts">
            <button className={'cmt-act' + (c.liked ? ' on' : '')} onClick={like} aria-pressed={c.liked} aria-label={'Нравится, ' + c.likes} disabled={c.mine}>
              {c.liked ? <I.heartFill size={14} /> : <I.heart size={14} />}{c.likes || ''}
            </button>
            {me.state === 'ok' && c.state === 'visible' ? <button className="cmt-act" onClick={onReply}><I.reply size={14} />Ответить</button> : null}
            {logged ? (
              <div className="cmt-more" ref={ref}>
                <button className="cmt-act" aria-label="Ещё" aria-expanded={!!menu} onClick={() => setMenu(menu ? null : 'main')}><I.more size={14} /></button>
                {menu === 'main' ? (
                  <div className="pop-menu" role="menu">
                    {c.mine && c.state === 'visible' ? <button role="menuitem" onClick={() => { setMenu(null); setEdit(true); }}>Изменить</button> : null}
                    {c.mine || me.admin ? <button role="menuitem" onClick={() => { setMenu(null); void remove(); }}>{c.mine ? 'Удалить' : 'Скрыть (модератор)'}</button> : null}
                    {!c.mine ? <button role="menuitem" onClick={() => setMenu('report')}>Пожаловаться</button> : null}
                  </div>
                ) : menu === 'report' ? (
                  <div className="pop-menu" role="menu" aria-label="Причина жалобы">
                    {(Object.keys(COMMENT_REASON_LABEL) as CommentReason[]).map((k) => <button key={k} role="menuitem" onClick={() => void report(k)}>{COMMENT_REASON_LABEL[k]}</button>)}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </article>
  );
}

/** Комментарий в ленте или профиле: с названием тайтла, без ответов. */
export function FeedComment({ c }: { c: Comment }) {
  const [reveal, setReveal] = useState(false);
  const blur = c.spoiler && !reveal && !c.mine;
  return (
    <article className="cmt">
      {c.author ? <Link to={'/u/' + c.author.handle} tabIndex={-1} aria-hidden="true"><Avatar a={c.author} size={40} /></Link> : <Avatar a={null} size={40} />}
      <div style={{ minWidth: 0 }}>
        <div className="cmt-head">
          {c.author ? <Link className="name" to={'/u/' + c.author.handle}>{c.author.displayName}</Link> : <span className="name faint">Профиль закрыт</span>}
          <span className="faint">в</span>
          {c.anime ? <Link to={'/anime/' + c.anime.url + '#comments'} style={{ fontWeight: 600 }}>{c.anime.title}</Link> : null}
          <span className="when">{ago(c.createdAt)}</span>
          {c.spoiler ? <span className="tag-spoiler">спойлер</span> : null}
        </div>
        <p className={'cmt-body' + (blur ? ' cmt-spoiler' : '')} onClick={() => blur && setReveal(true)}>{c.body.length > 400 ? c.body.slice(0, 380) + '…' : c.body}</p>
        {c.likes ? <div className="cmt-acts"><span className="cmt-act" style={{ cursor: 'default' }}><I.heart size={14} />{c.likes}</span></div> : null}
      </div>
    </article>
  );
}
