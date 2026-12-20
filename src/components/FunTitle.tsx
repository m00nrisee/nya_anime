// Личные блоки на странице тайтла: ставка на оценку, капсула времени, гонка с другом, любимый персонаж.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnimeFull, Entry } from '../../shared/types';
import type { Bet, CapsulePage, FavCharsPage, Race } from '../../shared/fun';
import { CAPSULE_MAX } from '../../shared/fun';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, plural } from '../lib/format';
import { Avatar } from './Avatar';
import { I, Modal, useLoad, useToast } from './ui';
import { Fold } from './layout';
import { FI } from './funIcons';
import './fun.css';

type Char = { id: number; title: string; poster: string; main: boolean };
type Friend = { handle: string; displayName: string; avatar: string | null };

export function FunTitle({ a, entry }: { a: AnimeFull; entry: Entry | null }) {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Fold id="t-fun" store="t-fun" also={['t-capsule', 't-race']} title="Для себя и друзей" icon={<I.sparkle size={17} />} hint="ставка, капсула времени, гонка, любимый персонаж">
      <div className="fun-grid">
        <BetCard a={a} entry={entry} />
        <CapsuleCard a={a} entry={entry} />
        <RaceCard a={a} />
        <FavCharCard a={a} />
      </div>
    </Fold>
  );
}

function FunCard({ id, icon, title, hint, children }: { id?: string; icon: React.ReactNode; title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <article id={id} className="fun-card anchor">
      <header><span className="fun-ico" aria-hidden="true">{icon}</span><h3>{title}</h3>{hint ? <span className="faint fun-hint">{hint}</span> : null}</header>
      {children}
    </article>
  );
}

// ---------- Ставка на оценку ----------
function BetCard({ a, entry }: { a: AnimeFull; entry: Entry | null }) {
  const toast = useToast();
  const r = useLoad(() => api.get<Bet>(`/api/anime/${a.id}/bet`), [a.id, entry?.score ?? null]);
  const b = r.data;
  const put = async (guess: number | null) => {
    try { await api.put(`/api/anime/${a.id}/bet`, { guess }); r.reload(); toast(guess ? `Ставка ${guess} принята` : 'Ставка снята'); } catch (e: any) { toast(e.message); }
  };
  if (!b) return null;
  if (b.locked && b.guess == null) return null;
  if (b.locked && b.guess != null && b.score != null) {
    const miss = b.score - b.guess;
    return (
      <FunCard icon={<FI.bet size={18} />} title="Ожидание и реальность">
        <div className="bet-vs">
          <div><span className="faint">ждал</span><b>{b.guess}</b></div>
          <span className="bet-arrow" aria-hidden="true">→</span>
          <div><span className="faint">поставил</span><b>{b.score}</b></div>
        </div>
        <p className="muted fun-note">{miss === 0 ? 'В точку! Ты знаешь себя лучше всех.' : miss > 0 ? `Тайтл приятно удивил: на ${miss} ${plural(miss, 'балл', 'балла', 'баллов')} лучше ожиданий.` : `Ждал большего: на ${-miss} ${plural(-miss, 'балл', 'балла', 'баллов')} ниже ставки.`}</p>
      </FunCard>
    );
  }
  return (
    <FunCard icon={<FI.bet size={18} />} title="Ставка на оценку" hint={b.guess ? 'можно поменять до оценки' : 'угадай до просмотра'}>
      <div className="bet-row" role="radiogroup" aria-label="Какую оценку поставишь">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} role="radio" aria-checked={b.guess === n} className={'bet-n' + (b.guess === n ? ' on' : '')} onClick={() => put(b.guess === n ? null : n)}>{n}</button>
        ))}
      </div>
      <p className="muted fun-note">{b.guess ? 'Когда поставишь оценку, покажем, насколько ты угадал.' : 'Сколько поставишь, когда досмотришь? После оценки сравним.'}</p>
    </FunCard>
  );
}

// ---------- Капсула времени ----------
function CapsuleCard({ a, entry }: { a: AnimeFull; entry: Entry | null }) {
  const toast = useToast();
  const r = useLoad(() => api.get<CapsulePage>(`/api/anime/${a.id}/capsules`), [a.id, entry?.status ?? null]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const p = r.data;
  const seal = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await api.post(`/api/anime/${a.id}/capsules`, { body: text }); setText(''); r.reload(); toast('Капсула запечатана — откроется, когда досмотришь'); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const del = async (id: number) => { try { await api.del('/api/capsules/' + id); r.reload(); } catch (e: any) { toast(e.message); } };
  if (!p) return null;
  const sealed = p.items.filter((c) => !c.openedAt), opened = p.items.filter((c) => c.openedAt);
  return (
    <FunCard id="t-capsule" icon={<FI.hourglass size={18} />} title="Капсула времени" hint={sealed.length ? `${sealed.length} ${plural(sealed.length, 'запечатана', 'запечатаны', 'запечатано')}` : undefined}>
      {opened.map((c) => (
        <div key={c.id} className="capsule open">
          <span className="faint">Ты написал после {c.episode ? c.episode + '-й серии' : 'начала'}, {fmtDate(c.createdAt)}</span>
          <p>{c.body}</p>
        </div>
      ))}
      {sealed.map((c) => (
        <div key={c.id} className="capsule sealed">
          <I.lock size={15} /><span>Запечатано {fmtDate(c.createdAt)}{c.episode ? ` · после ${c.episode}-й серии` : ''}</span>
          <button className="icon-btn" aria-label="Выбросить капсулу" title="Выбросить" onClick={() => del(c.id)}><I.trash size={14} /></button>
        </div>
      ))}
      {p.canWrite ? (
        <div className="col" style={{ gap: 8 }}>
          <textarea className="field" rows={2} maxLength={CAPSULE_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="Догадка, ожидание, письмо себе… Прочитаешь, когда отметишь «Просмотрено»" />
          <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
            <span className="faint" style={{ fontSize: 12 }}>{text.length}/{CAPSULE_MAX}</span>
            <button className="btn sm" disabled={busy || !text.trim()} onClick={seal}><I.lock size={14} />Запечатать</button>
          </div>
        </div>
      ) : !opened.length && !sealed.length ? <p className="muted fun-note">Тайтл уже просмотрен — капсулы пишут до финала.</p> : null}
    </FunCard>
  );
}

// ---------- Гонка по тайтлу ----------
const hm = (s: number) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} ч ${m} мин` : `${m} мин`; };

export function RaceView({ r, onAct }: { r: Race; onAct?: (id: number, action: string) => void }) {
  const side = (s: Race['me'], me: boolean) => (
    <div className={'race-side' + (me ? ' me' : '')}>
      <div className="row" style={{ gap: 8, minWidth: 0 }}><Avatar a={s} size={26} /><b className="ellipsis">{me ? 'Ты' : s.displayName}</b><span className="faint" style={{ marginLeft: 'auto' }}>{s.pct}%</span></div>
      <div className="race-bar"><i style={{ width: Math.min(100, s.pct / 0.9) + '%' }} /><span className="race-flag" aria-hidden="true"><FI.finish size={14} /></span></div>
      <span className="faint" style={{ fontSize: 12 }}>{hm(s.sec)} в плеере</span>
    </div>
  );
  return (
    <div className={'race state-' + r.state}>
      {side(r.me, true)}
      {side(r.rival, false)}
      <div className="race-foot">
        {r.state === 'pending' ? (r.mine === 'guest'
          ? <><span>{r.rival.displayName} зовёт тебя на гонку</span>{onAct ? <><button className="btn sm" onClick={() => onAct(r.id, 'accept')}>Принять</button><button className="btn sm ghost" onClick={() => onAct(r.id, 'decline')}>Отказаться</button></> : null}</>
          : <><span className="muted">Ждём, когда {r.rival.displayName} примет вызов</span>{onAct ? <button className="btn sm ghost" onClick={() => onAct(r.id, 'cancel')}>Отменить</button> : null}</>) : null}
        {r.state === 'active' ? <><span className="muted">Финиш — 90% времени всех серий, просмотренного в плеере</span>{onAct ? <button className="btn sm ghost" onClick={() => onAct(r.id, 'cancel')}>Сдаться</button> : null}</> : null}
        {r.state === 'done' ? <b className={r.won ? 'race-won' : 'race-lost'}>{r.won ? <><FI.cup size={15} /> Ты победил!</> : `${r.rival.displayName} финишировал первым`}</b> : null}
      </div>
    </div>
  );
}

function RaceCard({ a }: { a: AnimeFull }) {
  const toast = useToast();
  const r = useLoad(() => api.get<{ items: Race[] }>(`/api/anime/${a.id}/races`), [a.id]);
  const [pick, setPick] = useState(false);
  const act = async (id: number, action: string) => {
    try { await api.post(`/api/races/${id}/${action}`); r.reload(); } catch (e: any) { toast(e.message); }
  };
  const items = r.data?.items ?? [];
  const live = items.filter((x) => x.state === 'pending' || x.state === 'active');
  const last = items.find((x) => x.state === 'done');
  return (
    <FunCard id="t-race" icon={<FI.finish size={18} />} title="Гонка с другом" hint={live.length ? undefined : 'кто быстрее досмотрит'}>
      {live.map((x) => <RaceView key={x.id} r={x} onAct={act} />)}
      {!live.length && last ? <RaceView r={last} /> : null}
      {!live.length && !last ? <p className="muted fun-note">Считаем реальное время в плеере, а не отмеченные серии: перемотка не поможет.</p> : null}
      <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setPick(true)}><I.flame size={14} />Вызвать друга</button>
      {pick ? <FriendPicker a={a} onClose={() => setPick(false)} onDone={() => { setPick(false); r.reload(); toast('Вызов отправлен'); }} /> : null}
    </FunCard>
  );
}

function FriendPicker({ a, onClose, onDone }: { a: AnimeFull; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const f = useLoad(() => api.get<{ friends: Friend[] }>('/api/friends'), []);
  const go = async (handle: string) => {
    try { await api.post('/api/races', { handle, animeId: a.id }); onDone(); } catch (e: any) { toast(e.message); }
  };
  return (
    <Modal onClose={onClose} label="Выбор друга для гонки" title="Кого вызвать на гонку?" size="sm">
      <p className="muted" style={{ marginTop: 0 }}>Гонка по «{a.title}». Побеждает тот, кто первым наберёт 90% времени всех серий в плеере.</p>
      {!f.data ? <p className="muted">Загружаем друзей…</p> : !f.data.friends.length ? <p className="muted">Гонять можно только с друзьями — подпишитесь друг на друга. <Link to="/people">Найти людей</Link></p> : (
        <div className="col race-pick">
          {f.data.friends.map((x) => (
            <button key={x.handle} className="race-friend" onClick={() => go(x.handle)}><Avatar a={x} size={32} /><b>{x.displayName}</b><span className="faint">@{x.handle}</span></button>
          ))}
        </div>
      )}
    </Modal>
  );
}

// ---------- Любимый персонаж ----------
function FavCharCard({ a }: { a: AnimeFull }) {
  const toast = useToast();
  const r = useLoad(() => api.get<FavCharsPage>(`/api/anime/${a.id}/fav-chars`), [a.id]);
  const [open, setOpen] = useState(false);
  const p = r.data;
  const choose = async (charId: number | null) => {
    try { await api.put(`/api/anime/${a.id}/fav-char`, { charId }); setOpen(false); r.reload(); toast(charId ? 'Любимый персонаж выбран' : 'Выбор снят'); } catch (e: any) { toast(e.message); }
  };
  if (!p) return null;
  const mine = p.top.find((c) => c.charId === p.mine);
  return (
    <FunCard icon={<FI.heartArrow size={18} />} title="Любимый персонаж" hint={p.total ? `${p.total} ${plural(p.total, 'голос', 'голоса', 'голосов')}` : undefined}>
      {p.top.length ? (
        <div className="fav-top">
          {p.top.slice(0, 5).map((c, i) => (
            <figure key={c.charId} className={c.charId === p.mine ? 'mine' : ''}>
              <img src={c.image} alt="" loading="lazy" />
              {i === 0 ? <span className="fav-crown" aria-hidden="true"><FI.crown size={16} /></span> : null}
              <figcaption><b className="ellipsis">{c.name}</b><span className="faint">{c.votes}</span></figcaption>
            </figure>
          ))}
        </div>
      ) : <p className="muted fun-note">Пока никто не выбрал. Будь первым!</p>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn sm ghost" onClick={() => setOpen(true)}><I.heart size={14} />{p.mine ? 'Сменить' : 'Выбрать своего'}</button>
        {mine ? <span className="muted" style={{ fontSize: 13 }}>Твой выбор: {mine.name}</span> : null}
      </div>
      {open ? <CharPicker animeId={a.id} mine={p.mine} onClose={() => setOpen(false)} onPick={choose} title="Твой любимый персонаж" /> : null}
    </FunCard>
  );
}

export function CharPicker({ animeId, mine, onClose, onPick, title }: { animeId: number; mine: number | null; onClose: () => void; onPick: (id: number | null) => void; title: string }) {
  const [chars, setChars] = useState<Char[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    api.get<{ items: Char[] }>(`/api/anime/${animeId}/characters`).then((x) => alive && setChars(x.items)).catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [animeId]);
  return (
    <Modal onClose={onClose} label={title} title={title} size="lg">
      {err ? <p className="muted">{err}</p> : !chars ? <p className="muted">Загружаем персонажей…</p> : !chars.length ? <p className="muted">У этого тайтла нет списка персонажей.</p> : (
        <div className="char-grid">
          {chars.map((c) => (
            <button key={c.id} className={'char-pick' + (c.id === mine ? ' on' : '')} onClick={() => onPick(c.id === mine ? null : c.id)} aria-pressed={c.id === mine}>
              <img src={c.poster} alt="" loading="lazy" />
              <span>{c.title}</span>
              {c.main ? <i>главный</i> : null}
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}
