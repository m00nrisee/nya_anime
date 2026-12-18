import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { DmConversation, DmMessage, DmThread } from '../../shared/community';
import { MESSAGE_MAX } from '../../shared/community';
import { Avatar } from '../components/Avatar';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { ago, fmtDate, hhmm } from '../lib/format';

/** Обновлять, пока вкладка открыта: сообщения приходят без перезагрузки страницы. */
function usePoll(fn: () => void, ms: number) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === 'visible' && ref.current(), ms);
    return () => window.clearInterval(t);
  }, [ms]);
}

export default function Messages() {
  const { handle } = useParams();
  const threads = useLoad(() => api.get<{ items: DmThread[] }>('/api/dm'), []);
  usePoll(() => api.get<{ items: DmThread[] }>('/api/dm').then((r) => threads.setData(() => r)).catch(() => {}), 20000);
  return (
    <main className="wrap">
      <PageHead title="Сообщения" />
      <div className="dm">
        <aside className="dm-list" aria-label="Диалоги">
          {threads.error ? <ErrorBox text={threads.error} retry={threads.reload} /> : null}
          {threads.loading && !threads.data ? <Skeleton h={200} r={12} /> : null}
          {threads.data && !threads.data.items.length ? (
            <p className="muted" style={{ padding: 16, margin: 0, fontSize: 14 }}>Диалогов пока нет. Написать можно из профиля человека в разделе <Link className="link" to="/people">Люди</Link>.</p>
          ) : null}
          {threads.data?.items.map((t) => (
            <Link key={t.peer.handle} to={'/messages/' + t.peer.handle} className={'dm-thread' + (t.peer.handle === handle ? ' on' : '')}>
              <Avatar a={t.peer} size={40} />
              <span className="grow col" style={{ minWidth: 0, gap: 2 }}>
                <span className="row" style={{ gap: 6 }}>
                  <strong className="grow ellipsis" style={{ fontSize: 14 }}>{t.peer.displayName}</strong>
                  <span className="faint" style={{ fontSize: 12, flexShrink: 0 }}>{ago(t.lastAt)}</span>
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <span className="grow ellipsis muted" style={{ fontSize: 13 }}>{t.last ? (t.last.deleted ? 'Сообщение удалено' : (t.last.mine ? 'Ты: ' : '') + t.last.body) : ''}</span>
                  {t.unread ? <b className="dm-unread">{t.unread}</b> : null}
                </span>
              </span>
            </Link>
          ))}
        </aside>
        <section className="dm-pane">
          {handle ? <Conversation key={handle} handle={handle} onSent={threads.reload} /> : <div className="dm-empty muted">Выбери диалог слева</div>}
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
  const toast = useToast();
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const read = useRef(false);
  usePoll(() => api.get<DmConversation>(base).then((n) => r.setData((d) => d && { ...n, messages: merge(d.messages, n.messages), nextCursor: d.nextCursor })).catch(() => {}), 8000);
  useEffect(() => {
    // Открытый диалог прочитан: обновляем счётчик в шапке и список
    if (r.data && !read.current) { read.current = true; window.dispatchEvent(new Event('nya:counts')); onSent(); }
  }, [r.data, onSent]);
  useLayoutEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [r.data?.messages.length]);
  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const m = await api.post<{ message: DmMessage }>(base, { body });
      stick.current = true;
      r.setData((d) => d && { ...d, messages: [...d.messages, m.message] });
      setText('');
      onSent();
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const loadOlder = async () => {
    if (!r.data?.nextCursor) return;
    setOlder(true);
    stick.current = false;
    try {
      const n = await api.get<DmConversation>(base + '?before=' + r.data.nextCursor);
      r.setData((d) => d && { ...d, messages: [...n.messages, ...d.messages], nextCursor: n.nextCursor });
    } catch (e: any) { toast(e.message); } finally { setOlder(false); }
  };
  const remove = async (m: DmMessage) => {
    if (!confirm('Удалить сообщение у обоих?')) return;
    try { await api.del('/api/dm/messages/' + m.id); r.setData((d) => d && { ...d, messages: d.messages.map((x) => (x.id === m.id ? { ...x, deleted: true, body: '' } : x)) }); } catch (e: any) { toast(e.message); }
  };
  const report = async (m: DmMessage) => {
    if (!confirm('Отправить это сообщение модератору?')) return;
    try { await api.post('/api/dm/messages/' + m.id + '/report'); toast('Жалоба отправлена'); } catch (e: any) { toast(e.message); }
  };
  const clear = async () => {
    if (!confirm('Скрыть переписку у себя? У собеседника она останется.')) return;
    try { await api.del(base); onSent(); nav('/messages'); } catch (e: any) { toast(e.message); }
  };
  if (r.error) return <div style={{ padding: 20 }}><ErrorBox text={r.error} retry={r.reload} /></div>;
  if (!r.data) return <div style={{ padding: 20 }}><Skeleton h={300} r={12} /></div>;
  const c = r.data;
  let lastDay = '';
  return (
    <>
      <header className="dm-head">
        <Link to={'/u/' + c.peer.handle} className="row grow" style={{ gap: 10, minWidth: 0 }}>
          <Avatar a={c.peer} size={36} />
          <span className="col" style={{ minWidth: 0 }}><strong className="ellipsis">{c.peer.displayName}</strong><span className="faint" style={{ fontSize: 12 }}>@{c.peer.handle}</span></span>
        </Link>
        {c.messages.length ? <button className="btn ghost xs" onClick={clear}>Скрыть переписку</button> : null}
      </header>
      <div className="dm-msgs" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {c.nextCursor ? <button className="btn ghost xs" style={{ alignSelf: 'center' }} disabled={older} onClick={loadOlder}>{older ? 'Загружаю…' : 'Раньше'}</button> : null}
        {!c.messages.length ? <p className="muted" style={{ textAlign: 'center', fontSize: 14, margin: 'auto 0' }}>Начни разговор</p> : null}
        {c.messages.map((m) => {
          const day = fmtDate(m.at);
          const sep = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id} className="col" style={{ gap: 6 }}>
              {sep ? <span className="dm-day">{day}</span> : null}
              <div className={'dm-msg' + (m.mine ? ' mine' : '')}>
                <div className={'dm-bubble' + (m.deleted ? ' gone' : '')}>
                  {m.deleted ? 'Сообщение удалено' : m.body}
                  <span className="dm-time">{hhmm(m.at)}</span>
                </div>
                {!m.deleted ? (
                  <button className="dm-act" aria-label={m.mine ? 'Удалить сообщение' : 'Пожаловаться на сообщение'} title={m.mine ? 'Удалить у обоих' : 'Пожаловаться'} onClick={() => (m.mine ? remove(m) : report(m))}>
                    {m.mine ? <I.trash size={14} /> : <I.flag size={14} />}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {c.canSend ? (
        <form className="dm-compose" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <textarea className="field" rows={1} maxLength={MESSAGE_MAX} value={text} placeholder="Сообщение" aria-label="Текст сообщения"
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
          <button className="btn primary" disabled={busy || !text.trim()} aria-label="Отправить"><I.send size={16} /></button>
        </form>
      ) : (
        <div className="dm-compose muted" style={{ fontSize: 14 }}>{c.reason}{c.reason?.includes('открой') ? <> · <Link className="link" to="/profile">Профиль</Link></> : null}</div>
      )}
    </>
  );
}

const merge = (a: DmMessage[], b: DmMessage[]) => {
  const m = new Map(a.map((x) => [x.id, x]));
  for (const x of b) m.set(x.id, x);
  return [...m.values()].sort((x, y) => x.id - y.id);
};
