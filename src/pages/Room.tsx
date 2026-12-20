import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Room, RoomInviteFriend } from '../../shared/communityPlus';
import { ROOM_MSG_MAX, fmtTimecode, roomPosition } from '../../shared/communityPlus';
import { Avatar } from '../components/Avatar';
import { ErrorBox, I, Modal, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { FI } from '../components/funIcons';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { hhmm } from '../lib/format';
import { Preview } from './WatchPreview';
import { usePlayerRoom, type PlayerRoomControl } from '../lib/playerRoom';
import type { AnimeResponse } from './WatchPreview';
import '../components/community.css';
import { ComposeExtras, MsgBody, withGif } from '../components/Compose';
import type { GifItem } from '../../shared/gif';

export default function RoomPage() {
  const { code = '' } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const control = usePlayerRoom(user ? code : null, null);
  const room = control.sync?.room ?? null;
  const msgs = control.messages;
  const err = control.notice;
  const skew = control.sync?.offset ?? 0;
  const load = control.reload;
  const [tick, setTick] = useState(0);
  const [params,setParams]=useSearchParams();
  const [inviteOpen, setInviteOpen] = useState(params.get('invite')==='1');
  useEffect(()=>{if(params.get('invite')==='1'){setInviteOpen(true);setParams({}, {replace:true});}},[params,setParams]);
  const list = useRef<HTMLDivElement>(null);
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
  const invite = async () => {
    try { await navigator.clipboard.writeText(location.origin + '/rooms/' + code); toast({ text: 'Ссылка-приглашение скопирована', kind: 'success' }); } catch { toast('Не удалось скопировать'); }
  };
  const close = async () => {
    try { await api.post(`/api/rooms/${code}/close`); toast({ text: 'Комната закрыта', kind: 'success' }); nav('/anime/' + room.anime.url); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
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
              <span className="faint">{room.closed ? 'просмотр окончен' : room.state.playing ? 'идёт' : room.waiting?.count ? 'ожидаем участников' : 'пауза'}</span>
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              {!room.closed ? <button className="btn ghost sm" onClick={()=>setInviteOpen(true)}><I.users size={14} />Пригласить друзей</button> : null}
              {!room.closed ? <button className="btn ghost sm" onClick={invite}><I.copy size={14} />Копировать ссылку</button> : null}
              {room.host && !room.closed ? <button className="btn ghost sm danger" onClick={close}>Закрыть комнату</button> : null}
            </div>
          </div>
        </div>
        {!room.closed ? <RoomInlinePlayer key={code} room={room} control={control} /> : null}
        <div className="room-members">
          {room.members.map((m, i) => (
            <span key={m.author?.handle ?? 'x' + i} className={'room-member' + (m.online ? ' online' : '')} title={(m.author?.displayName ?? 'Профиль закрыт') + (m.host ? ' — хост' : '') + (m.online ? ', в комнате' : '')}>
              <Avatar a={m.author} size={30} />{m.host ? <span className="room-crown" aria-label="хост"><FI.crown size={13} /></span> : null}
            </span>
          ))}
        </div>
      </section>
      {inviteOpen && !room.closed ? <RoomInviteDialog key={code} code={code} onClose={()=>setInviteOpen(false)} /> : null}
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

function RoomInviteDialog({code,onClose}:{code:string;onClose:()=>void}) {
  const r=useLoad(()=>api.get<{items:RoomInviteFriend[]}>(`/api/rooms/${encodeURIComponent(code)}/friends`),[code]);
  const [query,setQuery]=useState(''),[busy,setBusy]=useState<string|null>(null);
  const toast=useToast();
  const invite=async(handle:string)=>{
    if(busy)return;setBusy(handle);
    try {
      await api.post(`/api/rooms/${encodeURIComponent(code)}/invite`,{handle});
      r.setData(d=>d&&{items:d.items.map(x=>x.author.handle===handle?{...x,invited:true}:x)});
      toast({text:'Приглашение отправлено',kind:'success'});
    }catch(e:any){toast({text:e.message,kind:'error'});r.reload();}
    finally{setBusy(null);}
  };
  const q=query.trim().toLowerCase();
  const list=r.data?.items.filter(x=>x.author.displayName.toLowerCase().includes(q)||x.author.handle.toLowerCase().includes(q))??[];
  return <Modal title="Пригласить друзей" label="Пригласить друзей" onClose={onClose}>
    <div className="col" style={{gap:12}}>
      <input className="field" aria-label="Поиск друга" placeholder="Найти друга" value={query} onChange={e=>setQuery(e.target.value)} />
      {r.error?<ErrorBox text={r.error} retry={r.reload}/>:null}
      {r.loading&&!r.data?<Skeleton h={160} r={12}/>:null}
      {r.data&&!list.length?<p className="muted">{q?'Никого не найдено':'У тебя пока нет друзей для приглашения'}</p>:null}
      <div className="room-invite-list">
        {list.map(({author,invited,inRoom})=><div className="room-invite-row" key={author.handle}>
          <Avatar a={author} size={38}/>
          <div className="col grow" style={{minWidth:0,gap:2}}><b className="ellipsis">{author.displayName}</b><small className="muted ellipsis">@{author.handle}</small></div>
          <button className={'btn sm '+(invited||inRoom?'ghost':'primary')} disabled={!!busy||invited||inRoom} onClick={()=>void invite(author.handle)}>{inRoom?'В комнате':invited?'Отправлено':busy===author.handle?'Отправляем…':'Пригласить'}</button>
        </div>)}
      </div>
    </div>
  </Modal>;
}

function RoomInlinePlayer({ room, control }: { room: Room; control: PlayerRoomControl }) {
  const r = useLoad(() => api.get<AnimeResponse>('/api/anime/' + encodeURIComponent(room.anime.url)), [room.anime.id]);
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  if (!r.data || r.data.anime.id !== room.anime.id) return <Skeleton h={360} r={14} />;
  return <Preview data={r.data} requested={String(room.state.episode)} embedded publicMode roomContext={control} />;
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
