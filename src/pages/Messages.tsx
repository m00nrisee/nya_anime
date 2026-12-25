import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { DmConversation, DmMessage, DmThread } from '../../shared/community';
import { MESSAGE_MAX } from '../../shared/community';
import { Avatar } from '../components/Avatar';
import { useConfirm } from '../components/ds';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { ago, dayIndex, fmtDate, hhmm } from '../lib/format';
import '../components/community.css';
import { ComposeExtras, MsgBody, previewText, withGif } from '../components/Compose';
import type { GifItem } from '../../shared/gif';

/** Обновлять, пока вкладка открыта: сообщения приходят без перезагрузки страницы. */
function usePoll(fn: () => void, ms: number) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === 'visible' && ref.current(), ms);
    return () => window.clearInterval(t);
  }, [ms]);
}

const dayTitle = (t: number) => {
  const d = dayIndex(Math.floor(Date.now() / 1000)) - dayIndex(t);
  return d === 0 ? 'Сегодня' : d === 1 ? 'Вчера' : fmtDate(t);
};

/** Одна галочка — доставлено, две — прочитано. */
const Ticks = ({ read }: { read: boolean }) => (
  <span className={'m2-ticks' + (read ? ' read' : '')} role="img" aria-label={read ? 'Прочитано' : 'Доставлено'} title={read ? 'Прочитано' : 'Доставлено'}>
    {read ? <I.checks size={15} /> : <I.check size={13} />}
  </span>
);

export default function Messages() {
  const { handle } = useParams();
  const threads = useLoad(() => api.get<{ items: DmThread[] }>('/api/dm'), []);
  const [q, setQ] = useState('');
  usePoll(() => api.get<{ items: DmThread[] }>('/api/dm').then((r) => threads.setData(() => r)).catch(() => {}), 20000);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (threads.data?.items ?? []).filter((t) => !s || t.peer.displayName.toLowerCase().includes(s) || t.peer.handle.includes(s));
  }, [threads.data, q]);
  const unread = (threads.data?.items ?? []).reduce((n, t) => n + t.unread, 0);
  return (
    <main className="wrap m2-page">
      <div className={'m2' + (handle ? ' has-peer' : '')}>
        <aside className="m2-side" aria-label="Диалоги">
          <div className="m2-side-head">
            <h1 className="h2">Сообщения{unread ? <span className="m2-total">{unread}</span> : null}</h1>
            <label className="m2-search">
              <I.search size={15} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по диалогам" aria-label="Поиск по диалогам" />
              {q ? <button type="button" className="icon-btn sm ghost" aria-label="Очистить" onClick={() => setQ('')}><I.x size={12} /></button> : null}
            </label>
          </div>
          <div className="m2-threads">
            {threads.error ? <div style={{ padding: 12 }}><ErrorBox text={threads.error} retry={threads.reload} /></div> : null}
            {threads.loading && !threads.data ? [0, 1, 2, 3].map((i) => <div key={i} className="m2-thread"><Skeleton w={44} h={44} r={22} /><div className="grow col" style={{ gap: 6 }}><Skeleton h={12} w="50%" /><Skeleton h={10} w="80%" /></div></div>) : null}
            {threads.data && !threads.data.items.length ? (
              <div className="m2-empty small"><I.chat size={24} /><b>Диалогов пока нет</b><span>Написать можно со страницы профиля — найди людей в разделе <Link className="link" to="/people">Люди</Link></span></div>
            ) : null}
            {threads.data?.items.length && !list.length ? <p className="faint" style={{ padding: '12px 16px', margin: 0, fontSize: 13 }}>Никого не нашлось</p> : null}
            {list.map((t) => (
              <Link key={t.peer.handle} to={'/messages/' + t.peer.handle} className={'m2-thread' + (t.peer.handle === handle ? ' on' : '') + (t.unread ? ' unread' : '')} aria-current={t.peer.handle === handle ? 'page' : undefined}>
                <Avatar a={t.peer} size={44} />
                <span className="grow col" style={{ minWidth: 0, gap: 3 }}>
                  <span className="row" style={{ gap: 6 }}>
                    <strong className="grow ellipsis">{t.peer.displayName}</strong>
                    {t.last?.mine && !t.last.deleted ? <Ticks read={!!t.last.read} /> : null}
                    <span className="m2-time">{ago(t.lastAt)}</span>
                  </span>
                  <span className="row" style={{ gap: 6 }}>
                    <span className="grow ellipsis m2-preview">{t.last ? (t.last.deleted ? <i>Сообщение удалено</i> : <>{t.last.mine ? <span className="faint">Вы: </span> : null}{previewText(t.last.body)}</>) : ''}</span>
                    {t.unread ? <b className="m2-badge">{t.unread > 99 ? '99+' : t.unread}</b> : null}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </aside>
        <section className="m2-main" aria-label="Переписка">
          {handle ? <Conversation key={handle} handle={handle} onSent={threads.reload} /> : (
            <div className="m2-empty"><span className="m2-empty-ico"><I.chat size={30} /></span><b>Выбери диалог</b><span>Переписка откроется здесь</span></div>
          )}
        </section>
      </div>
    </main>
  );
}

function Conversation({ handle, onSent }: { handle: string; onSent: () => void }) {
  const base = '/api/dm/' + encodeURIComponent(handle);
  const r = useLoad(() => api.get<DmConversation>(base), [handle]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState(false);
  const [menu, setMenu] = useState(false);
  const [below, setBelow] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const read = useRef(false);
  usePoll(() => api.get<DmConversation>(base).then((n) => r.setData((d) => d && { ...n, messages: merge(d.messages, n.messages), nextCursor: d.nextCursor })).catch(() => {}), 8000);
  useEffect(() => {
    // Открытый диалог прочитан: обновляем счётчик в шапке и список
    if (r.data && !read.current) { read.current = true; window.dispatchEvent(new Event('nya:counts')); onSent(); input.current?.focus(); }
  }, [r.data, onSent]);
  useLayoutEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [r.data?.messages.length]);
  useEffect(() => {
    if (!menu) return;
    const c = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    window.addEventListener('mousedown', c);
    return () => window.removeEventListener('mousedown', c);
  }, [menu]);
  const toBottom = () => { if (box.current) box.current.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }); };
  const send = async (gif?: GifItem) => {
    const body = withGif(text, gif ?? null).trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const m = await api.post<{ message: DmMessage }>(base, { body });
      stick.current = true;
      r.setData((d) => d && { ...d, messages: [...d.messages, m.message] });
      setText('');
      onSent();
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); input.current?.focus(); }
  };
  const loadOlder = async () => {
    if (!r.data?.nextCursor) return;
    setOlder(true);
    stick.current = false;
    try {
      const n = await api.get<DmConversation>(base + '?before=' + r.data.nextCursor);
      r.setData((d) => d && { ...d, messages: [...n.messages, ...d.messages], nextCursor: n.nextCursor });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setOlder(false); }
  };
  const remove = async (m: DmMessage) => {
    if (!(await confirm({ title: 'Удалить сообщение?', text: 'Оно исчезнет у обоих собеседников.', ok: 'Удалить', danger: true }))) return;
    try { await api.del('/api/dm/messages/' + m.id); r.setData((d) => d && { ...d, messages: d.messages.map((x) => (x.id === m.id ? { ...x, deleted: true, body: '' } : x)) }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const report = async (m: DmMessage) => {
    if (!(await confirm({ title: 'Пожаловаться на сообщение?', text: 'Модератор увидит только это сообщение.', ok: 'Отправить жалобу', danger: true }))) return;
    try { await api.post('/api/dm/messages/' + m.id + '/report'); toast({ text: 'Жалоба отправлена', kind: 'success' }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const copy = async (m: DmMessage) => { try { await navigator.clipboard.writeText(m.body); toast({ text: 'Текст скопирован', kind: 'success' }); } catch { toast('Не удалось скопировать'); } };
  const clear = async () => {
    setMenu(false);
    if (!(await confirm({ title: 'Скрыть переписку?', text: 'Она пропадёт только у тебя. У собеседника всё останется.', ok: 'Скрыть', danger: true }))) return;
    try { await api.del(base); onSent(); nav('/messages'); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  if (r.error) return <div style={{ padding: 20 }}><ErrorBox text={r.error} retry={r.reload} /></div>;
  if (!r.data) return <div className="col" style={{ padding: 20, gap: 12 }}><Skeleton h={44} w="40%" /><Skeleton h={300} r={16} /></div>;
  const c = r.data;
  const left = MESSAGE_MAX - text.length;
  return (
    <>
      <header className="m2-head">
        <Link to="/messages" className="icon-btn ghost m2-back" aria-label="Назад к диалогам"><I.left size={18} /></Link>
        <Link to={'/u/' + c.peer.handle} className="row grow" style={{ gap: 12, minWidth: 0 }}>
          <Avatar a={c.peer} size={40} />
          <span className="col" style={{ minWidth: 0, gap: 1 }}><strong className="ellipsis">{c.peer.displayName}</strong><span className="faint" style={{ fontSize: 12 }}>@{c.peer.handle}</span></span>
        </Link>
        <div ref={menuRef} style={{ position: 'relative' }}>
          <button className="icon-btn ghost" aria-label="Действия с диалогом" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><I.more size={17} /></button>
          {menu ? (
            <div className="pop-menu" role="menu" style={{ left: 'auto', right: 0, top: 42 }}>
              <Link role="menuitem" to={'/u/' + c.peer.handle} className="pop-link"><I.user size={15} />Открыть профиль</Link>
              {c.messages.length ? <><hr /><button role="menuitem" className="danger" onClick={clear}><I.eyeOff size={15} />Скрыть переписку</button></> : null}
            </div>
          ) : null}
        </div>
      </header>
      <div className="m2-msgs" ref={box} onScroll={(e) => { const el = e.currentTarget; const far = el.scrollHeight - el.scrollTop - el.clientHeight; stick.current = far < 80; setBelow(far > 300); }}>
        {c.nextCursor ? <button className="btn ghost xs" style={{ alignSelf: 'center' }} aria-busy={older} onClick={loadOlder}>Показать раньше</button> : null}
        {!c.messages.length ? (
          <div className="m2-empty"><Avatar a={c.peer} size={64} /><b>{c.peer.displayName}</b><span>Это начало вашей переписки. Напиши что-нибудь!</span></div>
        ) : null}
        {c.messages.map((m, i) => {
          const prev = c.messages[i - 1], next = c.messages[i + 1];
          const newDay = !prev || dayIndex(prev.at) !== dayIndex(m.at);
          const joinUp = !!prev && !newDay && prev.mine === m.mine && m.at - prev.at < 300;
          const joinDown = !!next && next.mine === m.mine && next.at - m.at < 300 && dayIndex(next.at) === dayIndex(m.at);
          return (
            <div key={m.id} className="col">
              {newDay ? <span className="m2-day"><span>{dayTitle(m.at)}</span></span> : null}
              <div className={'m2-msg' + (m.mine ? ' mine' : '') + (joinUp ? ' up' : '') + (joinDown ? ' down' : '')}>
                <div className={'m2-bubble' + (m.deleted ? ' gone' : '')}>
                  {m.deleted ? <><I.eyeOff size={13} />Сообщение удалено</> : <MsgBody as="span" className="m2-text" text={m.body} />}
                  <span className="m2-stamp" title={`${fmtDate(m.at)}, ${hhmm(m.at)}`}>{hhmm(m.at)}{m.mine && !m.deleted ? <Ticks read={m.id <= (c.peerRead ?? 0)} /> : null}</span>
                </div>
                {!m.deleted ? (
                  <div className="m2-tools">
                    <button className="icon-btn sm ghost" title="Скопировать" aria-label="Скопировать текст" onClick={() => copy(m)}><I.copy size={13} /></button>
                    <button className="icon-btn sm ghost" title={m.mine ? 'Удалить у обоих' : 'Пожаловаться'} aria-label={m.mine ? 'Удалить сообщение' : 'Пожаловаться на сообщение'} onClick={() => (m.mine ? remove(m) : report(m))}>
                      {m.mine ? <I.trash size={13} /> : <I.flag size={13} />}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {below ? <button className="m2-down" aria-label="К последним сообщениям" onClick={toBottom}><I.chevron size={18} /></button> : null}
      {c.canSend ? (
        <form className="m2-compose" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <div className="m2-input">
            <ComposeExtras inputRef={input} value={text} onChange={setText} onGif={(g) => void send(g)} />
            <textarea ref={input} rows={1} maxLength={MESSAGE_MAX} value={text} placeholder="Сообщение" aria-label="Текст сообщения"
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
            {left < 200 ? <span className={'c2-left' + (left < 30 ? ' low' : '')}>{left}</span> : null}
          </div>
          <button className="m2-send" disabled={!text.trim()} aria-busy={busy} aria-label="Отправить" title="Отправить · Enter"><I.send size={17} /></button>
        </form>
      ) : (
        <div className="m2-locked"><I.lock size={15} />{c.reason}{c.reason?.includes('открой') ? <> · <Link className="link" to="/profile">Профиль</Link></> : null}</div>
      )}
    </>
  );
}

const merge = (a: DmMessage[], b: DmMessage[]) => {
  const m = new Map(a.map((x) => [x.id, x]));
  for (const x of b) m.set(x.id, x);
  return [...m.values()].sort((x, y) => x.id - y.id);
};
