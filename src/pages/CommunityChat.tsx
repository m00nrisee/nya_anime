import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ChatMessage, CommenterState } from '../../shared/community';
import { CHAT_MAX } from '../../shared/community';
import { Avatar } from '../components/Avatar';
import { QuickProfile } from '../components/Comments';
import { OwnerBadge } from '../components/OwnerBadge';
import { useConfirm } from '../components/ds';
import { ErrorBox, I, Skeleton, useToast } from '../components/ui';
import { api } from '../lib/api';
import { fmtDate, hhmm } from '../lib/format';
import { ComposeExtras, MsgBody, previewText, withGif } from '../components/Compose';
import type { GifItem } from '../../shared/gif';

type Page = { items: ChatMessage[]; hasMore: boolean; me: CommenterState };
const POLL = 8000;
const exact = (t: number) => `${fmtDate(t)}, ${hhmm(t)}`;
const when = (t: number) => (new Date(t * 1000).toDateString() === new Date().toDateString() ? hhmm(t) : exact(t));

/** Общий чат сообщества: одна лента на весь сайт, новые сообщения подгружаются сами. */
export function GlobalChat() {
  const [items, setItems] = useState<ChatMessage[] | null>(null);
  const [me, setMe] = useState<CommenterState | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = useRef(0);
  const stick = useRef(true);
  const toast = useToast();
  const confirm = useConfirm();

  const load = async () => {
    setError('');
    try {
      const p = await api.get<Page>('/api/chat');
      setItems(p.items); setMe(p.me); setHasMore(p.hasMore);
      last.current = p.items.length ? p.items[p.items.length - 1].id : 0;
      stick.current = true;
    } catch (e: any) { setError(e.message); }
  };
  useEffect(() => { void load(); }, []);

  // Опрос новых сообщений, пока вкладка видна
  useEffect(() => {
    const tick = window.setInterval(async () => {
      if (document.hidden || !items) return;
      try {
        const p = await api.get<Page>('/api/chat?after=' + last.current);
        if (p.items.length) {
          const el = box.current;
          stick.current = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          last.current = p.items[p.items.length - 1].id;
          setItems((xs) => [...(xs ?? []), ...p.items.filter((x) => !xs?.some((y) => y.id === x.id))]);
        }
      } catch { /* следующая попытка через POLL */ }
    }, POLL);
    return () => window.clearInterval(tick);
  }, [items]);

  // Новое внизу: прокручиваем, если пользователь и так был внизу
  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items]);

  const loadOlder = async () => {
    if (!items?.length) return;
    setOlder(true);
    const el = box.current, h = el?.scrollHeight ?? 0;
    try {
      const p = await api.get<Page>('/api/chat?before=' + items[0].id);
      stick.current = false;
      setItems([...p.items, ...items]); setHasMore(p.hasMore);
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - h; });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setOlder(false); }
  };

  const send = async (gif?: GifItem) => {
    const body = withGif(text, gif ?? null).trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ message: ChatMessage }>('/api/chat', { body, replyId: reply?.id });
      stick.current = true;
      last.current = Math.max(last.current, r.message.id);
      setItems((xs) => [...(xs ?? []), r.message]);
      setText(''); setReply(null);
      input.current?.focus();
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };

  const remove = async (m: ChatMessage) => {
    if (!(await confirm({ title: 'Удалить сообщение?', text: 'Вместо текста останется пометка «удалено».', ok: 'Удалить', danger: true }))) return;
    try {
      await api.del('/api/chat/' + m.id);
      setItems((xs) => xs?.map((x) => (x.id === m.id ? { ...x, state: 'deleted', body: '' } : x)) ?? null);
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };

  const jump = (id: number) => {
    const el = document.getElementById('m-' + id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  };

  if (error) return <ErrorBox text={error} retry={load} />;
  if (!items || !me) return <Skeleton h={480} r={16} />;
  return (
    <section className="gchat" aria-label="Общий чат">
      <div className="gchat-log" ref={box} role="log" aria-live="polite">
        {hasMore ? <button className="btn ghost sm gchat-older" aria-busy={older} onClick={loadOlder}>Показать раньше</button> : null}
        {!items.length ? <div className="gchat-empty"><I.chat size={26} /><b>Здесь пока тихо</b><span>Поздоровайся — это общий чат для всех зрителей Nya</span></div> : null}
        {items.map((m, i) => {
          const prev = items[i - 1];
          const same = prev && prev.state === 'visible' && prev.author?.handle === m.author?.handle && m.createdAt - prev.createdAt < 300 && !m.reply;
          return (
            <article key={m.id} id={'m-' + m.id} className={'gmsg' + (m.mine ? ' mine' : '') + (same ? ' same' : '')}>
              <div className="gmsg-ava">{same ? null : m.author ? <Link to={'/u/' + m.author.handle} tabIndex={-1} aria-hidden="true"><Avatar a={m.author} size={34} /></Link> : <Avatar a={null} size={34} />}</div>
              <div className="gmsg-main">
                {same ? null : (
                  <div className="gmsg-head">
                    {m.author ? <Link className="gmsg-name" to={'/u/' + m.author.handle}>{m.author.displayName}</Link> : <span className="gmsg-name faint">Профиль закрыт</span>}
                    {m.author?.badge === 'owner' ? <OwnerBadge small /> : null}
                    <time title={exact(m.createdAt)}>{when(m.createdAt)}</time>
                  </div>
                )}
                {m.reply ? (
                  <button type="button" className="c2-quote" onClick={() => jump(m.reply!.id)}>
                    <span className="c2-quote-to"><I.reply size={13} />в ответ {m.reply.name ? <b>{m.reply.name}</b> : null}</span>
                    <span className={'c2-quote-text' + (m.reply.text ? '' : ' muted')}>{m.reply.text ?? 'Сообщение удалено'}</span>
                  </button>
                ) : null}
                {m.state === 'deleted' ? <p className="gmsg-body gone"><I.eyeOff size={13} />Сообщение удалено</p> : <MsgBody className="gmsg-body" text={m.body} />}
              </div>
              {m.state === 'visible' ? (
                <div className="gmsg-acts">
                  {me.state === 'ok' ? <button className="icon-btn ghost sm" aria-label="Ответить" data-tip="Ответить" onClick={() => { setReply(m); input.current?.focus(); }}><I.reply size={15} /></button> : null}
                  {m.mine || me.admin ? <button className="icon-btn ghost sm" aria-label="Удалить" data-tip="Удалить" onClick={() => remove(m)}><I.trash size={15} /></button> : null}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
      {me.state === 'ok' ? (
        <form className="gchat-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          {reply ? (
            <div className="gchat-reply"><I.reply size={13} />Ответ для <b>{reply.author?.displayName ?? 'участника'}</b><span className="faint">{previewText(reply.body).slice(0, 60)}</span>
              <button type="button" className="icon-btn ghost sm" aria-label="Не отвечать" onClick={() => setReply(null)}><I.x size={14} /></button>
            </div>
          ) : null}
          <div className="gchat-row">
            <Avatar a={me.author} size={34} />
            <ComposeExtras inputRef={input} value={text} onChange={setText} onGif={(g) => void send(g)} />
            <textarea ref={input} className="field" rows={1} value={text} maxLength={CHAT_MAX} placeholder="Написать в общий чат" aria-label="Сообщение в общий чат"
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
            <button className="btn primary" disabled={!text.trim()} aria-busy={busy} aria-label="Отправить"><I.send size={16} /></button>
          </div>
        </form>
      ) : me.state === 'guest' ? (
        <div className="gchat-gate"><Link className="btn primary sm" to="/login">Войти</Link><span className="muted">чтобы писать в общий чат</span></div>
      ) : me.state === 'moderated' ? (
        <div className="gchat-gate muted">Профиль скрыт модератором — писать нельзя</div>
      ) : (
        <div className="gchat-gate col"><QuickProfile disabled={me.state === 'disabled'} onDone={load} /></div>
      )}
    </section>
  );
}
