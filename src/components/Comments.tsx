import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Comment, CommentPage, CommentReason, CommentThread, CommenterState } from '../../shared/community';
import { COMMENT_MAX, COMMENT_REASON_LABEL, discussionHref } from '../../shared/community';
import type { SocialMe } from '../../shared/social';
import { toggleVote, votesOf, type Mark, type Votes } from '../lib/vote';
import { api } from '../lib/api';
import { ago, fmtDate, hhmm, plural } from '../lib/format';
import { Avatar } from './Avatar';
import { OwnerBadge } from './OwnerBadge';
import { useConfirm } from './ds';
import { ErrorBox, I, Skeleton, useLoad, useToast } from './ui';
import './community.css';
import { cleanText } from '../lib/filters';
import { findTimecodes, fmtTimecode } from '../../shared/communityPlus';
import { seekTo } from '../lib/seek';
import { useCommentPlayback } from '../lib/commentPlayback';
import { commentTiming } from '../../shared/commentTiming';
import { EpisodeMoments } from './Moments';
import { ComposeExtras, GifChip, MsgBody, takeGif, withGif, type TcLinks } from './Compose';
import { gifLabel, type GifItem } from '../../shared/gif';

type Sort = 'new' | 'top';
const exact = (t: number) => `${fmtDate(t)}, ${hhmm(t)}`;

/** Обсуждение серий: сколько серий посмотрено (для скрытия спойлеров) и переход к ветке серии. */
/** Куда отправлять новые комментарии: обсуждение тайтла или публикации. */
const BaseCtx = createContext('');
const EpCtx = createContext<{ progress: number | null; pick?: (n: number) => void; maxSec: number; maxEpisode: number; single: boolean }>({ progress: null, maxSec: 0, maxEpisode: 0, single: false });
const tcLabel = (c: Comment) => (c.timecode != null && c.episode ? fmtTimecode(c.timecode) : null);
/** Таймкоды в тексте становятся ссылками, если понятно, к какой серии они относятся. */
function useTcLinks(c: Comment): TcLinks | undefined {
  const ep = useContext(EpCtx);
  const episode = c.episode ?? (ep.single ? 1 : null);
  return episode ? { max: ep.maxSec, seek: (sec) => seekTo(episode, sec) } : undefined;
}

/** Обсуждение тайтла или публикации (postId): читать может любой, писать — с открытым профилем. episodes — сколько серий вышло, progress — сколько посмотрено. */
export function Comments({ animeId = 0, postId, episodes = 0, progress = null, animeUrl, durationSec = 0, single = false }: { animeId?: number; postId?: number; episodes?: number; progress?: number | null; animeUrl?: string; durationSec?: number; single?: boolean }) {
  const base = postId ? `/api/news/${postId}/comments` : `/api/anime/${animeId}/comments`;
  const [sort, setSort] = useState<Sort>('new');
  const [episode, setEpisode] = useState<number | null>(null);
  const epq = episode ? `&episode=${episode}` : '';
  const r = useLoad(() => api.get<CommentPage>(`${base}?sort=${sort}${epq}`), [base, sort, episode]);
  const [more, setMore] = useState(false);
  const [fresh, setFresh] = useState<number | null>(null);
  const toast = useToast();
  const page = r.data;
  const add = (c: Comment) => { setFresh(c.id); r.setData((d) => d && { ...d, total: d.total + 1, items: [{ ...c, latest: [] }, ...d.items] }); };
  const loadMore = async () => {
    if (!page?.nextCursor) return;
    setMore(true);
    try {
      const n = await api.get<CommentPage>(`${base}?sort=${sort}${epq}&cursor=${page.nextCursor}`);
      r.setData((d) => d && { ...d, items: [...d.items, ...n.items.filter((x) => !d.items.some((y) => y.id === x.id))], nextCursor: n.nextCursor });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setMore(false); }
  };
  const counts = new Map((page?.episodes ?? []).map((e) => [e.episode, e.count]));
  const maxEp = Math.min(5000, Math.max(episodes, episode ?? 0, ...counts.keys()));
  const pick = (n: number | null) => { setEpisode(n); document.getElementById('comments')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  return (
    <BaseCtx.Provider value={base}>
    <EpCtx.Provider value={{ progress, pick: maxEp > 1 ? pick : undefined, maxSec: durationSec, maxEpisode: maxEp, single }}>
    <section className="c2" id="comments" aria-label="Обсуждение">
      <header className="c2-top">
        <h2 className="h2">Обсуждение</h2>
        {page ? <span className="c2-count">{page.total}</span> : null}
        {maxEp > 1 ? (
          <label className="c2-ep">
            
            <select className="c2-ep-sel" value={episode ?? ''} onChange={(e) => setEpisode(e.target.value ? Number(e.target.value) : null)} aria-label="Обсуждение серии">
              <option value="">Все серии</option>
              {Array.from({ length: maxEp }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{`${progress != null && n <= progress ? '✓ ' : ''}Серия ${n}`}{counts.get(n) ? ` (${counts.get(n)})` : ''}</option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="seg c2-sort" role="radiogroup" aria-label="Порядок комментариев">
          <button role="radio" aria-checked={sort === 'new'} onClick={() => setSort('new')}><I.clock size={13} />Новые</button>
          <button role="radio" aria-checked={sort === 'top'} onClick={() => setSort('top')}><I.heart size={13} />Популярные</button>
        </div>
      </header>
      {episode ? (
        <div className="c2-epbar">
          <I.chat size={14} /><span className="grow">Обсуждение <b>{episode}-й серии</b>{progress != null && episode > progress ? ' — ты её ещё не смотрел, сообщения скрыты как спойлеры' : ''}</span>
          {episode > 1 ? <button className="btn ghost sm" onClick={() => setEpisode(episode - 1)} aria-label="Предыдущая серия"><I.left size={14} /></button> : null}
          {episode < maxEp ? <button className="btn ghost sm" onClick={() => setEpisode(episode + 1)} aria-label="Следующая серия"><I.right size={14} /></button> : null}
          <button className="btn ghost sm" onClick={() => setEpisode(null)}>Все серии</button>
        </div>
      ) : null}
      {episode && (progress == null || episode <= progress) ? <EpisodeMoments animeId={animeId} episode={episode} canReact={progress != null && episode <= progress} animeUrl={animeUrl} /> : null}
      {page ? <Composer key={episode ?? 0} me={page.me} animeId={animeId} episode={episode} onPosted={add} onProfile={r.reload} /> : null}
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !page ? <div className="col" style={{ gap: 14 }}>{[0, 1, 2].map((i) => <div key={i} className="row" style={{ gap: 12, alignItems: 'flex-start' }}><Skeleton w={40} h={40} r={20} /><div className="grow col" style={{ gap: 8 }}><Skeleton h={14} w="30%" /><Skeleton h={40} /></div></div>)}</div> : null}
      {page && !page.items.length ? (
        <div className="c2-empty"><I.chat size={26} /><b>Пока тихо</b><span>{episode ? `Начни обсуждение ${episode}-й серии` : postId ? 'Будь первым — поделись мнением о публикации' : 'Начни обсуждение — поделись впечатлением о тайтле'}</span></div>
      ) : null}
      <div className="c2-list">
        {page?.items.map((c) => (
          <Thread key={c.id} c={c} me={page.me} animeId={animeId} fresh={fresh === c.id} onChange={(x) => r.setData((d) => d && { ...d, items: d.items.map((y) => (y.id === x.id ? x : y)) })} />
        ))}
      </div>
      {page?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} aria-busy={more} onClick={loadMore}>Показать ещё</button> : null}
    </section>
    </EpCtx.Provider>
    </BaseCtx.Provider>
  );
}

function Composer({ me, animeId, episode, onPosted, onProfile, parentId, onCancel, autoFocus, replyTo }: { me: CommenterState; animeId: number; episode?: number | null; onPosted: (c: Comment) => void; onProfile: () => void; parentId?: number; onCancel?: () => void; autoFocus?: boolean; replyTo?: string }) {
  if (me.state === 'guest') return (
    <div className="c2-gate">
      <span className="c2-gate-ico"><I.chat size={18} /></span>
      <span className="grow" style={{ fontSize: 14 }}><b>Присоединяйся к обсуждению</b><br /><span className="muted">Войди, чтобы писать комментарии и отвечать</span></span>
      <Link className="btn primary sm" to={'/login?next=' + encodeURIComponent(location.pathname + '#comments')}>Войти</Link>
    </div>
  );
  if (me.state === 'moderated') return <div className="notice-err"><I.lock size={16} />Профиль скрыт модератором: писать комментарии нельзя.</div>;
  if (me.state !== 'ok') return <QuickProfile disabled={me.state === 'disabled'} onDone={onProfile} />;
  return <Editor animeId={animeId} episode={episode} parentId={parentId} onPosted={onPosted} onCancel={onCancel} autoFocus={autoFocus} author={me.author} replyTo={replyTo} />;
}

function Editor({ animeId, episode, parentId, onPosted, onCancel, autoFocus, author, edit, replyTo }: { animeId: number; episode?: number | null; parentId?: number; onPosted: (c: Comment) => void; onCancel?: () => void; autoFocus?: boolean; author?: CommenterState['author']; edit?: Comment; replyTo?: string }) {
  const draft = takeGif(edit?.body ?? '');
  const [text, setText] = useState(draft.text);
  const [gif, setGif] = useState<GifItem | null>(draft.gif);
  const [spoiler, setSpoiler] = useState(edit?.spoiler ?? false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(!!(autoFocus || edit || parentId));
  const ctx = useContext(EpCtx);
  const withTc = !parentId && !edit;
  const found = withTc ? findTimecodes(text, ctx.maxSec) : [];
  const timestamp = found[0]?.sec ?? null;
  const player = useCommentPlayback(animeId);
  const base = useContext(BaseCtx);
  const [draftEpisode, setDraftEpisode] = useState<number | null>(null);
  const timing = commentTiming({ discussionEpisode: episode, single: ctx.single, timestamp, draftEpisode, playerEpisode: player?.episode ?? null });
  // Freeze the inferred episode once a timestamp appears; later player changes must not rebind the draft.
  useEffect(() => {
    if (timestamp === null) setDraftEpisode(null);
    else if (withTc && !episode && !ctx.single && draftEpisode === null && player) setDraftEpisode(player.episode);
  }, [timestamp, withTc, episode, ctx.single, draftEpisode, player?.episode]);
  const playerTime = player?.t;
  const canInsertTime = withTc && playerTime != null && playerTime > 0 && !!player
    && (!episode || episode === player.episode) && (!ctx.single || player.episode === 1)
    && (!draftEpisode || draftEpisode === player.episode);
  const toast = useToast();
  const ref = useRef<HTMLTextAreaElement>(null);
  const insertTime = () => {
    if (!canInsertTime || !player || playerTime == null) return;
    if (!episode && !ctx.single) setDraftEpisode(player.episode);
    const el = ref.current, at = el ? el.selectionStart : text.length, end = el ? el.selectionEnd : at;
    const before = text.slice(0, at), tail = text.slice(end);
    const piece = (before && !/\s$/.test(before) ? ' ' : '') + fmtTimecode(playerTime) + (tail && !/^\s/.test(tail) ? ' ' : ' ');
    const next = (before + piece + tail).slice(0, COMMENT_MAX);
    setText(next);
    requestAnimationFrame(() => { el?.focus(); const p = Math.min(next.length, before.length + piece.length); el?.setSelectionRange(p, p); });
  };
  useEffect(() => { if (autoFocus || (open && !edit && !parentId)) ref.current?.focus(); }, [autoFocus, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    if ((!text.trim() && !gif) || busy) return;
    const body = withGif(text, gif);
    // Первый таймкод из текста привязывает комментарий к моменту серии (для «Обсуждаемых моментов»)
    if (withTc && timestamp !== null && timing.episode === null) {
      toast({ text: 'Укажи серию для таймкода', kind: 'error' });
      return;
    }
    setBusy(true);
    try {
      const r = edit
        ? await api.put<{ comment: Comment }>(`/api/comments/${edit.id}`, { body, spoiler })
        : await api.post<{ comment: Comment }>(base, { body, spoiler, parentId, ...(!parentId && timing.episode !== null ? timing : {}) });
      onPosted(r.comment);
      setText('');
      setDraftEpisode(null);
      setGif(null);
      setSpoiler(false);
      if (!parentId && !edit) setOpen(false);
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const left = COMMENT_MAX - text.length;
  if (!open) return (
    <button type="button" className="c2-collapsed" onClick={() => setOpen(true)}>
      {author ? <Avatar a={author} size={36} /> : null}
      <span>{episode ? `Что думаешь о ${episode}-й серии?` : base.startsWith('/api/news/') ? 'Что думаешь о публикации?' : 'Что думаешь о тайтле?'}</span>
      <I.edit size={16} />
    </button>
  );
  return (
    <form className={'c2-editor' + (edit ? ' edit' : '') + (parentId ? ' reply' : '')} onSubmit={(e) => { e.preventDefault(); void send(); }}>
      {author && !edit && !parentId ? <Avatar a={author} size={36} /> : null}
      <div className="c2-editor-box">
        {replyTo ? <span className="c2-replying"><I.reply size={13} />Ответ для <b>{replyTo}</b></span> : null}
        <textarea ref={ref} value={text} maxLength={COMMENT_MAX} rows={parentId ? 2 : 3} placeholder={parentId ? 'Твой ответ' : episode ? `Что думаешь о ${episode}-й серии? Про следующие — под спойлер` : base.startsWith('/api/news/') ? 'Что думаешь о публикации?' : 'Что думаешь о тайтле? Без спойлеров — или отметь их'} aria-label="Текст комментария"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(); if (e.key === 'Escape' && onCancel) onCancel(); }} />
        {gif ? <GifChip gif={gif} onRemove={() => setGif(null)} /> : null}
        <div className={'c2-tools' + (timestamp !== null && !episode && !ctx.single ? ' crowded' : '')}>
          <ComposeExtras inputRef={ref} value={text} onChange={setText} onGif={setGif} />
          <button type="button" className={'c2-chip' + (spoiler ? ' on' : '')} aria-pressed={spoiler} onClick={() => setSpoiler(!spoiler)} title="Текст будет скрыт под размытием">
            <I.eyeOff size={14} /><span className="c2-chip-t">Спойлер</span>
          </button>
          {canInsertTime && player && playerTime != null ? (
            <button type="button" className="c2-chip" onClick={insertTime} title={`Вставить время · серия ${player.episode}`}>
              <I.clock size={14} />{fmtTimecode(playerTime)}
            </button>
          ) : null}
          {timestamp !== null && !episode && !ctx.single ? (
            <label className="c2-chip" title="Серия, которую откроет таймкод">
              <I.play size={13} />
              <select className="c2-ep-sel" aria-label="Серия таймкода" value={timing.episode ?? ''} onChange={e => setDraftEpisode(Number(e.target.value) || null)}>
                <option value="">Выбери серию</option>
                {Array.from({ length: Math.max(ctx.maxEpisode, timing.episode ?? 0) }, (_, i) => <option key={i + 1} value={i + 1}>Серия {i + 1}</option>)}
              </select>
            </label>
          ) : null}
          {found.length ? <span className="c2-tc-hint hide-phone" title="Время в тексте станет ссылкой на момент серии"><I.play size={10} />{found.length === 1 ? 'момент ' + fmtTimecode(found[0].sec) : found.length + ' ' + plural(found.length, 'момент', 'момента', 'моментов')}</span> : withTc && !canInsertTime ? <span className="c2-tc-hint faint hide-phone" title="Напиши время, например 20:12 — оно станет ссылкой на момент серии">20:12 → ссылка на момент</span> : null}
          <span className="grow" />
          {left < 300 ? <span className={'c2-left' + (left < 50 ? ' low' : '')}>{left}</span> : <span className="c2-hint hide-phone"><kbd>Ctrl</kbd> + <kbd>Enter</kbd></span>}
          {onCancel || (!edit && !parentId) ? <button type="button" className="btn ghost sm" onClick={() => { if (onCancel) onCancel(); else { setOpen(false); setText(''); setDraftEpisode(null); } }}>Отмена</button> : null}
          <button className="btn primary sm" disabled={!text.trim() && !gif} aria-busy={busy}><I.send size={14} />{edit ? 'Сохранить' : parentId ? 'Ответить' : 'Отправить'}</button>
        </div>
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
      toast({ text: 'Профиль открыт — можно писать', kind: 'success' });
      window.dispatchEvent(new Event('nya:counts'));
      onDone();
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return (
    <form className="c2-quick" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="row" style={{ gap: 12 }}>
        <span className="c2-gate-ico"><I.user size={18} /></span>
        <span className="col" style={{ gap: 2 }}><b style={{ fontSize: 14 }}>{disabled ? 'Твой профиль закрыт' : 'Как тебя подписать?'}</b><span className="faint" style={{ fontSize: 13 }}>{disabled ? 'Открой его, чтобы писать в обсуждении' : 'Псевдоним и имя увидят другие участники'}</span></span>
      </div>
      <div className="c2-quick-row">
        <span className="field-prefix"><span aria-hidden="true">@</span><input className="field" placeholder="moonrise" aria-label="Псевдоним" required minLength={3} maxLength={24} pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{2,23}" value={handle} onChange={(e) => setHandle(e.target.value)} /></span>
        <input className="field" placeholder="Имя на сайте" aria-label="Имя" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" aria-busy={busy}>{disabled ? 'Открыть профиль' : 'Готово'}</button>
      </div>
      <span className="faint" style={{ fontSize: 12 }}>Логин, Telegram и оценки не показываются. <Link className="link" style={{ fontSize: 12 }} to="/profile">Все настройки профиля</Link></span>
    </form>
  );
}

function Thread({ c, me, animeId, onChange, fresh }: { c: CommentThread; me: CommenterState; animeId: number; onChange: (c: CommentThread) => void; fresh?: boolean }) {
  const [replying, setReplying] = useState<Comment | null>(null);
  const [all, setAll] = useState<Comment[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [newId, setNewId] = useState<number | null>(null);
  const toast = useToast();
  const replies = all ?? c.latest;
  const hidden = c.replies - replies.length;
  const loadAll = async () => {
    setLoading(true);
    try { setAll((await api.get<{ items: Comment[] }>(`/api/comments/${c.id}/replies`)).items); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setLoading(false); }
  };
  const setReply = (x: Comment) => {
    if (all) setAll(all.map((y) => (y.id === x.id ? x : y)));
    else onChange({ ...c, latest: c.latest.map((y) => (y.id === x.id ? x : y)) });
  };
  const threadAuthor = c.author?.handle;
  return (
    <div className={'c2-thread' + (fresh ? ' fresh' : '') + (c.likes >= 10 ? ' hot' : '') + (c.mine ? ' mine' : '')}>
      <CommentView c={c} me={me} onChange={(x) => onChange({ ...c, ...x })} onReply={() => setReplying(c)} hasReplies={!!(replies.length || hidden > 0 || replying)} />
      {replies.length || hidden > 0 || replying ? (
        <div className="c2-replies">
          {hidden > 0 && !all ? (
            <button className="c2-more" aria-busy={loading} onClick={loadAll}><span className="c2-more-line" />Ещё {hidden} {plural(hidden, 'ответ', 'ответа', 'ответов')}</button>
          ) : null}
          {replies.map((x) => <CommentView key={x.id} c={x} me={me} small op={!!threadAuthor && x.author?.handle === threadAuthor} fresh={newId === x.id} onChange={setReply} onReply={() => setReplying(x)} />)}
          {replying ? (
            <Composer me={me} animeId={animeId} parentId={replying.id} autoFocus replyTo={replying.author?.displayName} onCancel={() => setReplying(null)} onProfile={() => location.reload()}
              onPosted={(x) => { setReplying(null); setNewId(x.id); if (all) setAll([...all, x]); else onChange({ ...c, replies: c.replies + 1, latest: [...c.latest, x] }); }} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Цитата комментария, на который ответили: имя и начало текста; нажатие подсвечивает исходный комментарий. */
function QuoteChip({ q, to }: { q: NonNullable<Comment['quote']>; to?: string }) {
  const jump = () => {
    const el = document.getElementById('c-' + q.id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    window.setTimeout(() => el.classList.remove('flash'), 1600);
  };
  return (
    <button type="button" className="c2-quote" onClick={jump} title="Показать комментарий, на который ответили">
      <span className="c2-quote-to"><I.reply size={13} />в ответ {to ? <b>{to}</b> : 'на комментарий'}</span>
      <span className={'c2-quote-text' + (q.text ? '' : ' muted')}>{q.text ?? (q.spoiler ? 'Комментарий со спойлером' : 'Комментарий удалён')}</span>
    </button>
  );
}

function CommentView({ c, me, small, op, fresh, hasReplies, onChange, onReply }: { c: Comment; me: CommenterState; small?: boolean; op?: boolean; fresh?: boolean; hasReplies?: boolean; onChange: (c: Comment) => void; onReply: () => void }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [menu, setMenu] = useState<'main' | 'report' | null>(null);
  const [pop, setPop] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const ref = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);
  // Меню у последнего комментария не помещается внизу страницы (.page обрезает) — открываем вверх
  useLayoutEffect(() => {
    if (!menu) { setUp(false); return; }
    const m = ref.current?.querySelector('.pop-menu') as HTMLElement | null;
    if (!m) return;
    const r = m.getBoundingClientRect(), page = ref.current?.closest('.page')?.getBoundingClientRect();
    const limit = Math.min(window.innerHeight, page ? page.bottom : Infinity) - 8;
    if (!up && r.bottom > limit) setUp(true);
  }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(null);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [menu]);
  const logged = me.state !== 'guest';
  const vote = async (mark: Mark) => {
    if (!logged) return toast('Войди, чтобы отмечать комментарии');
    const prev = votesOf(c);
    onChange({ ...c, ...toggleVote(prev, mark) });
    if (mark === 'like' && !c.liked) { setPop(true); window.setTimeout(() => setPop(false), 450); }
    try { const r = await api.post<Votes>(`/api/comments/${c.id}/${mark}`); onChange({ ...c, ...r }); } catch (e: any) { onChange({ ...c, ...prev }); toast({ text: e.message, kind: 'error' }); }
  };
  const remove = async () => {
    setMenu(null);
    const ok = await confirm(c.mine ? { title: 'Удалить комментарий?', text: 'Вместо текста останется пометка «удалён автором». Ответы сохранятся.', ok: 'Удалить', danger: true } : { title: 'Скрыть комментарий?', text: 'Его увидят только модераторы. Действие можно отменить в очереди модерации.', ok: 'Скрыть', danger: true });
    if (!ok) return;
    try { await api.del(`/api/comments/${c.id}`); onChange({ ...c, state: c.mine ? 'deleted' : 'hidden', body: c.mine ? '' : c.body }); toast({ text: c.mine ? 'Комментарий удалён' : 'Комментарий скрыт', kind: 'success' }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const report = async (reason: CommentReason) => {
    setMenu(null);
    try { await api.post(`/api/comments/${c.id}/report`, { reason }); toast({ text: 'Жалоба отправлена модератору', kind: 'success' }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const copyLink = async () => {
    setMenu(null);
    try { await navigator.clipboard.writeText(location.origin + location.pathname + '#comments'); toast({ text: 'Ссылка на обсуждение скопирована', kind: 'success' }); } catch { toast('Не удалось скопировать'); }
  };
  const ep = useContext(EpCtx);
  const tcLinks = useTcLinks(c);
  const gone = c.state === 'deleted' || (c.state === 'hidden' && !c.body);
  const ahead = c.episode != null && ep.progress != null && c.episode > ep.progress;
  const blur = (c.spoiler || ahead) && !reveal && !c.mine;
  const size = small ? 30 : 40;
  return (
    <article id={'c-' + c.id} className={'c2-item' + (small ? ' small' : '') + (c.quote ? ' deep' : '') + (fresh ? ' fresh' : '') + (c.mine ? ' mine' : '')} aria-label={'Комментарий ' + (c.author?.displayName ?? '')}>
      <div className="c2-side">
        {c.author ? <Link to={'/u/' + c.author.handle} tabIndex={-1} aria-hidden="true"><Avatar a={c.author} size={size} /></Link> : <Avatar a={null} size={size} />}
        {hasReplies ? <span className="c2-line" aria-hidden="true" /> : null}
      </div>
      <div className="c2-main">
        <div className="c2-head">
          {c.author ? <Link className="c2-name" to={'/u/' + c.author.handle}>{c.author.displayName}</Link> : <span className="c2-name faint">Профиль закрыт</span>}
          {c.author?.badge === 'owner' ? <OwnerBadge small /> : null}
          {c.mine ? <span className="c2-badge you">вы</span> : op ? <span className="c2-badge">автор ветки</span> : null}
          {c.replyTo && !c.quote ? <span className="c2-to"><I.reply size={11} />{c.replyTo.displayName}</span> : null}
          {!small && c.likes >= 10 ? <span className="c2-badge hot"><I.flame size={11} />в центре внимания</span> : null}
          {c.episode && !c.parentId ? (ep.pick ? <button type="button" className="c2-badge ep" onClick={() => ep.pick!(c.episode!)} title="Открыть обсуждение этой серии">Серия {c.episode}</button> : <span className="c2-badge ep">Серия {c.episode}</span>) : null}
          {tcLabel(c) && !findTimecodes(c.body, ep.maxSec).length ? <button type="button" className="c2-badge tc" onClick={() => seekTo(c.episode!, c.timecode!)} title="Открыть плеер на этом моменте"><I.clock size={11} />{tcLabel(c)}</button> : null}
          <span className="c2-when" title={exact(c.createdAt)}>{ago(c.createdAt)}{c.editedAt ? ' · изменён' : ''}</span>
        </div>
        {c.quote ? <QuoteChip q={c.quote} to={c.replyTo?.displayName} /> : null}
        {edit ? (
          <Editor animeId={0} edit={c} onCancel={() => setEdit(false)} onPosted={(x) => { setEdit(false); onChange({ ...c, ...x }); }} autoFocus />
        ) : gone ? (
          <p className="c2-body gone"><I.eyeOff size={14} />{c.state === 'deleted' ? 'Комментарий удалён автором' : 'Комментарий скрыт модератором'}</p>
        ) : (
          <div className={'c2-body' + (blur ? ' blur' : '')}>
            {c.state === 'hidden' ? <span className="c2-flag"><I.eyeOff size={12} />скрыт модератором — видишь как админ</span> : null}
            {c.body.length > 700 && !open ? <p onClick={() => blur && setReveal(true)}>{cleanText(gifLabel(c.body).slice(0, 600))}… <button className="link" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>Читать дальше</button></p> : <MsgBody text={c.body} onClick={() => blur && setReveal(true)} tc={blur ? undefined : tcLinks} />}
            {blur ? <button className="c2-veil" onClick={() => setReveal(true)}><span className="c2-spoiler"><I.eye size={14} />{ahead && !c.spoiler ? `Про ${c.episode}-ю серию — ты её ещё не смотрел. Показать?` : 'Спойлер — нажми, чтобы прочитать'}</span></button> : null}
          </div>
        )}
        {!gone && !edit ? (
          <div className="c2-acts">
            <button className={'c2-act like' + (c.liked ? ' on' : '') + (pop ? ' pop' : '')} onClick={() => vote('like')} aria-pressed={c.liked} aria-label={`Нравится${c.likes ? ', ' + c.likes : ''}`} disabled={c.mine} title={c.mine ? 'Свой комментарий отметить нельзя' : undefined}>
              {c.liked ? <I.heartFill size={17} /> : <I.heart size={17} />}<span>{c.likes || ''}</span>
            </button>
            <button className={'c2-act dislike' + (c.disliked ? ' on' : '')} onClick={() => vote('dislike')} aria-pressed={c.disliked} aria-label={`Не нравится${c.dislikes ? ', ' + c.dislikes : ''}`} disabled={c.mine} title={c.mine ? 'Свой комментарий отметить нельзя' : 'Не нравится'}>
              {c.disliked ? <I.heartCrackFill size={17} /> : <I.heartCrack size={17} />}<span>{c.dislikes || ''}</span>
            </button>
            {me.state === 'ok' && c.state === 'visible' ? <button className="c2-act" onClick={onReply}><I.reply size={15} />Ответить</button> : null}
            {logged ? (
              <div className={'c2-menu' + (up ? ' up' : '')} ref={ref}>
                <button className="c2-act icon" aria-label="Ещё действия" aria-haspopup="menu" aria-expanded={!!menu} onClick={() => setMenu(menu ? null : 'main')}><I.more size={15} /></button>
                {menu === 'main' ? (
                  <div className="pop-menu" role="menu">
                    <button role="menuitem" onClick={copyLink}><I.copy size={15} />Ссылка на обсуждение</button>
                    {c.mine && c.state === 'visible' ? <button role="menuitem" onClick={() => { setMenu(null); setEdit(true); }}><I.edit size={15} />Изменить</button> : null}
                    {!c.mine ? <button role="menuitem" onClick={() => setMenu('report')}><I.flag size={15} />Пожаловаться</button> : null}
                    {c.mine || me.admin ? <><hr /><button role="menuitem" className="danger" onClick={() => void remove()}><I.trash size={15} />{c.mine ? 'Удалить' : 'Скрыть как модератор'}</button></> : null}
                  </div>
                ) : menu === 'report' ? (
                  <div className="pop-menu" role="menu" aria-label="Причина жалобы">
                    <span className="pop-title">Что не так?</span>
                    {(Object.keys(COMMENT_REASON_LABEL) as CommentReason[]).map((k) => <button key={k} role="menuitem" onClick={() => void report(k)}>{COMMENT_REASON_LABEL[k]}</button>)}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

/** Комментарий в ленте или профиле: с названием тайтла, без ответов. */
export function FeedComment({ c }: { c: Comment }) {
  const [reveal, setReveal] = useState(false);
  const blur = c.spoiler && !reveal && !c.mine;
  return (
    <article className="c2-item feed">
      <div className="c2-side">{c.author ? <Link to={'/u/' + c.author.handle} tabIndex={-1} aria-hidden="true"><Avatar a={c.author} size={40} /></Link> : <Avatar a={null} size={40} />}</div>
      <div className="c2-main">
        <div className="c2-head">
          {c.author ? <Link className="c2-name" to={'/u/' + c.author.handle}>{c.author.displayName}</Link> : <span className="c2-name faint">Профиль закрыт</span>}
          <span className="c2-when" title={exact(c.createdAt)}>{ago(c.createdAt)}</span>
        </div>
        {c.anime ? <Link className="c2-anime" to={discussionHref(c.anime)}><I.chat size={12} />{c.anime.title}{c.episode ? ` · серия ${c.episode}` : ''}</Link> : null}
        <div className={'c2-body' + (blur ? ' blur' : '')}>
          {c.body.length > 400 ? <p onClick={() => blur && setReveal(true)}>{cleanText(gifLabel(c.body).slice(0, 380) + '…')}</p> : <MsgBody text={c.body} onClick={() => blur && setReveal(true)} />}
          {blur ? <button className="c2-veil" onClick={() => setReveal(true)}><span className="c2-spoiler"><I.eye size={14} />Спойлер — нажми, чтобы прочитать</span></button> : null}
        </div>
        {c.likes ? <div className="c2-acts"><span className="c2-act static"><I.heart size={15} />{c.likes}</span></div> : null}
      </div>
    </article>
  );
}
