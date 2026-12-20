import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Room, RoomMessage, RoomState } from '../../shared/communityPlus';
import { ROOM_MSG_MAX, fmtTimecode, parseTimecode, roomPosition } from '../../shared/communityPlus';
import { Avatar } from '../components/Avatar';
import { ErrorBox, I, Poster, Skeleton, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { hhmm } from '../lib/format';
import { seekHref } from '../lib/seek';
import '../components/community.css';
import { ComposeExtras, MsgBody, withGif } from '../components/Compose';
import type { GifItem } from '../../shared/gif';

const POLL_MS = 3000;

/** Совместный просмотр: общее состояние плеера (серия, пауза, позиция) и чат.
 *  Само видео — в плеере на странице тайтла: ссылка «Открыть плеер» передаёт ?room=<код>,
 *  плеер по контракту сам опрашивает /api/rooms/<код> и держит позицию хоста. */
export default function RoomPage() {
  const { code = '' } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [room, setRoom] = useState<Room | null>(null);
  const [msgs, setMsgs] = useState<RoomMessage[]>([]);
  const [err, setErr] = useState('');
  const [skew, setSkew] = useState(0);
  const [tick, setTick] = useState(0);
  const last = useRef(0);
  const list = useRef<HTMLDivElement>(null);

  const load = async () => {
    try {
      const r = await api.get<Room>(`/api/rooms/${code}?after=${last.current}`);
      setSkew(r.serverNow - Date.now());
      setRoom(r);
      if (r.messages.length) {
        last.current = r.messages[r.messages.length - 1].id;
        setMsgs((m) => [...m, ...r.messages.filter((x) => !m.some((y) => y.id === x.id))].slice(-300));
      }
      setErr('');
    } catch (e: any) { setErr(e.message); }
  };
  useEffect(() => {
    if (!user) return;
    last.current = 0; setMsgs([]); setRoom(null);
    void load();
    const t = window.setInterval(() => { if (!document.hidden) void load(); }, POLL_MS);
    return () => window.clearInterval(t);
  }, [code, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = window.setInterval(() => setTick((x) => x + 1), 1000); return () => window.clearInterval(t); }, []);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [msgs.length]);

  if (!user) return (
    <main className="wrap col" style={{ paddingTop: 32, maxWidth: 560, gap: 14 }}>
      <h1 className="h2">Совместный просмотр</h1>
      <p className="muted">Войди, чтобы зайти в комнату и смотреть вместе с друзьями.</p>
      <Link className="btn primary" style={{ alignSelf: 'flex-start' }} to={'/login?next=/rooms/' + code}>Войти</Link>
    </main>
  );
  if (err && !room) return <main className="wrap col" style={{ paddingTop: 24, gap: 12 }}><ErrorBox text={err} retry={load} /><Link className="link" to="/">На главную</Link></main>;
  if (!room) return <main className="wrap col" style={{ paddingTop: 24 }}><Skeleton h={320} r={18} /></main>;

  void tick;
  const pos = roomPosition(room.state, Date.now() + skew);
  const setState = async (patch: Partial<Pick<RoomState, 'episode' | 'playing' | 'position'>>) => {
    try { const r = await api.put<{ state: RoomState }>(`/api/rooms/${code}/state`, patch); setRoom((x) => x && { ...x, state: r.state }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const invite = async () => {
    try { await navigator.clipboard.writeText(location.origin + '/rooms/' + code); toast({ text: 'Ссылка-приглашение скопирована', kind: 'success' }); } catch { toast('Не удалось скопировать'); }
  };
  const close = async () => {
    try { await api.post(`/api/rooms/${code}/close`); toast({ text: 'Комната закрыта', kind: 'success' }); nav('/anime/' + room.anime.url); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const playerHref = seekHref(room.anime.url, room.state.episode, pos).replace('#', `&room=${code}#`);
  return (
    <main className="wrap room" style={{ paddingTop: 20, paddingBottom: 64 }}>
      <section className="room-main col">
        <div className="room-top card pad">
          <Poster src={room.anime.poster} alt="" className="room-poster" />
          <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
            <span className="faint" style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>Совместный просмотр{room.closed ? ' · закрыт' : ''}</span>
            <Link to={'/anime/' + room.anime.url} className="h2 ellipsis" style={{ margin: 0 }}>{room.anime.title}</Link>
            <div className="room-state" aria-live="polite">
              <span className={'room-dot' + (room.state.playing && !room.closed ? ' on' : '')} aria-hidden="true" />
              <b>Серия {room.state.episode}</b>
              <span className="room-time">{fmtTimecode(pos)}</span>
              <span className="faint">{room.closed ? 'просмотр окончен' : room.state.playing ? 'идёт' : 'пауза'}</span>
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              {!room.closed ? <a className="btn primary sm" href={playerHref}><I.play size={14} />Открыть плеер</a> : null}
              {!room.closed ? <button className="btn ghost sm" onClick={invite}><I.copy size={14} />Пригласить</button> : null}
              {room.host && !room.closed ? <button className="btn ghost sm danger" onClick={close}>Закрыть комнату</button> : null}
            </div>
          </div>
        </div>
        {room.host && !room.closed ? <HostControls state={room.state} pos={pos} onSet={setState} /> : !room.closed ? <p className="faint" style={{ margin: 0, fontSize: 13 }}>Серией и паузой управляет хост. Открой плеер — он подстроится под позицию комнаты.</p> : null}
        <div className="room-members">
          {room.members.map((m, i) => (
            <span key={m.author?.handle ?? 'x' + i} className={'room-member' + (m.online ? ' online' : '')} title={(m.author?.displayName ?? 'Профиль закрыт') + (m.host ? ' — хост' : '') + (m.online ? ', в комнате' : '')}>
              <Avatar a={m.author} size={30} />{m.host ? <span className="room-crown" aria-label="хост">★</span> : null}
            </span>
          ))}
        </div>
      </section>
      <section className="room-chat card" aria-label="Чат комнаты">
        <div className="room-msgs" ref={list}>
          {msgs.length ? msgs.map((m) => (
            <div key={m.id} className={'room-msg' + (m.mine ? ' mine' : '')}>
              <Avatar a={m.author} size={26} />
              <div className="col" style={{ gap: 2, minWidth: 0 }}>
                <span className="faint" style={{ fontSize: 12 }}>{m.author?.displayName ?? 'Профиль закрыт'} · {hhmm(m.at)}</span>
                <MsgBody as="span" className="room-text" text={m.body} />
              </div>
            </div>
          )) : <div className="c2-empty" style={{ margin: 'auto' }}><I.chat size={22} /><span>Сообщений пока нет — поздоровайся</span></div>}
        </div>
        {!room.closed ? <ChatBox code={code} onSent={load} /> : null}
      </section>
    </main>
  );
}

function HostControls({ state, pos, onSet }: { state: RoomState; pos: number; onSet: (p: Partial<RoomState>) => void }) {
  const [to, setTo] = useState('');
  const toast = useToast();
  const jump = () => { const s = parseTimecode(to); if (s === null) return toast({ text: 'Время — в виде 12:34', kind: 'error' }); onSet({ position: s }); setTo(''); };
  return (
    <div className="room-host card pad">
      <b style={{ fontSize: 14 }}>Пульт хоста</b>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn ghost sm" disabled={state.episode <= 1} onClick={() => onSet({ episode: state.episode - 1, position: 0, playing: false })} aria-label="Предыдущая серия"><I.left size={14} /></button>
        <span style={{ fontSize: 14, minWidth: 74, textAlign: 'center' }}>Серия {state.episode}</span>
        <button className="btn ghost sm" onClick={() => onSet({ episode: state.episode + 1, position: 0, playing: false })} aria-label="Следующая серия"><I.right size={14} /></button>
        <button className="btn primary sm" onClick={() => onSet({ playing: !state.playing, position: pos })}>{state.playing ? 'Пауза' : <><I.play size={14} />Старт</>}</button>
        <button className="btn ghost sm" onClick={() => onSet({ position: Math.max(0, pos - 10) })}>−10 с</button>
        <button className="btn ghost sm" onClick={() => onSet({ position: pos + 10 })}>+10 с</button>
        <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); jump(); }}>
          <input className="field" style={{ width: 84 }} value={to} onChange={(e) => setTo(e.target.value.replace(/[^\d:]/g, '').slice(0, 8))} placeholder="мм:сс" inputMode="numeric" aria-label="Перейти ко времени" />
          <button className="btn ghost sm" disabled={!to}>Перейти</button>
        </form>
      </div>
    </div>
  );
}

function ChatBox({ code, onSent }: { code: string; onSent: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const send = async (gif?: GifItem) => {
    const body = withGif(text, gif ?? null).trim();
    if (!body || busy) return;
    setBusy(true);
    try { await api.post(`/api/rooms/${code}/messages`, { body }); setText(''); onSent(); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return (
    <form className="room-input" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <ComposeExtras inputRef={input} value={text} onChange={setText} onGif={(g) => void send(g)} />
      <input ref={input} className="field" value={text} maxLength={ROOM_MSG_MAX} onChange={(e) => setText(e.target.value)} placeholder="Сообщение в комнату" aria-label="Сообщение" />
      <button className="btn primary sm" disabled={!text.trim()} aria-busy={busy} aria-label="Отправить"><I.send size={14} /></button>
    </form>
  );
}
