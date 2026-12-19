import { useState } from 'react';
import type { MomentEmoji, MomentsPage } from '../../shared/communityPlus';
import { MOMENT_EMOJI, MOMENT_LABEL, fmtTimecode, parseTimecode } from '../../shared/communityPlus';
import { api } from '../lib/api';
import { seekTo } from '../lib/seek';
import { I, useLoad, useToast } from './ui';

/** Реакции зрителей к моментам серии: «здесь все плакали». Клик — открыть плеер на этом месте. */
export function EpisodeMoments({ animeId, episode, canReact }: { animeId: number; episode: number; canReact: boolean; animeUrl?: string }) {
  const r = useLoad(() => api.get<MomentsPage>(`/api/anime/${animeId}/moments?episode=${episode}`), [animeId, episode]);
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const items = r.data?.items ?? [];
  const react = async (emoji: MomentEmoji | null, sec: number) => {
    setBusy(true);
    try { await api.put(`/api/anime/${animeId}/moments`, { episode, sec, emoji }); r.reload(); setTime(''); setOpen(false); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const addAt = (emoji: MomentEmoji) => {
    const sec = parseTimecode(time);
    if (sec === null) return toast({ text: 'Укажи время в серии, например 12:34', kind: 'error' });
    void react(emoji, sec);
  };
  if (!items.length && !canReact) return null;
  return (
    <div className="moments">
      <div className="moments-head">
        <b>Моменты серии</b>
        <span className="faint">{items.length ? 'на что отреагировали зрители' : 'пока никто не отметил'}</span>
        <span className="grow" />
        {canReact ? <button className="btn ghost sm" onClick={() => setOpen(!open)} aria-expanded={open}><I.plus size={14} />Отметить момент</button> : null}
      </div>
      {open ? (
        <div className="moments-add">
          <label className="c2-chip c2-tc"><I.clock size={14} /><input autoFocus value={time} onChange={(e) => setTime(e.target.value.replace(/[^\d:]/g, '').slice(0, 8))} placeholder="мм:сс" inputMode="numeric" aria-label="Время в серии" /></label>
          {MOMENT_EMOJI.map((e) => <button key={e} className="moment-emo" disabled={busy} onClick={() => addAt(e)} title={MOMENT_LABEL[e]} aria-label={MOMENT_LABEL[e]}>{e}</button>)}
        </div>
      ) : null}
      {items.length ? (
        <div className="moments-list">
          {items.map((m) => (
            <span key={m.sec} className={'moment' + (m.mine ? ' mine' : '')}>
              <button className="moment-go" onClick={() => seekTo(episode, m.sec)} title={`${MOMENT_LABEL[m.top]} — открыть плеер на ${fmtTimecode(m.sec)}`}>
                <span className="moment-e">{m.top}</span>{fmtTimecode(m.sec)}<span className="faint">×{m.total}</span>
              </button>
              {m.mine ? <button className="moment-x" disabled={busy} onClick={() => react(null, m.sec)} aria-label="Убрать мою реакцию" title="Убрать мою реакцию"><I.x size={11} /></button> : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
