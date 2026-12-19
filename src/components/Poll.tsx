import { useEffect, useState } from 'react';
import type { Poll, PollInput } from '../../shared/communityPlus';
import { POLL_OPTION_MAX, POLL_QUESTION_MAX } from '../../shared/communityPlus';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { plural } from '../lib/format';
import { I, Modal, useToast } from './ui';

/** Опросы для списка записей одним запросом. */
export function usePolls(kind: 'news' | 'club', ids: number[]) {
  const key = ids.join(',');
  const [polls, setPolls] = useState<Record<number, Poll>>({});
  useEffect(() => {
    if (!key) return;
    let alive = true;
    api.get<{ items: Record<number, Poll> }>(`/api/polls?kind=${kind}&ids=${key}`).then((r) => alive && setPolls((p) => ({ ...p, ...r.items }))).catch(() => {});
    return () => { alive = false; };
  }, [kind, key]);
  const set = (ownerId: number, p: Poll | null) => setPolls((x) => { const n = { ...x }; if (p) n[ownerId] = p; else delete n[ownerId]; return n; });
  return [polls, set] as const;
}

/** Опрос: до голоса — кнопки вариантов, после — полосы с процентами. Голос можно поменять. */
export function PollBlock({ poll, onChange }: { poll: Poll; onChange: (p: Poll) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const voted = poll.voted !== null;
  const vote = async (option: number | null) => {
    if (!user) return toast('Войди, чтобы голосовать');
    setBusy(true);
    try { onChange((await api.post<{ poll: Poll }>(`/api/polls/${poll.id}/vote`, { option })).poll); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const max = Math.max(1, ...poll.options.map((o) => o.votes));
  return (
    <div className="poll" role="group" aria-label={'Опрос: ' + poll.question}>
      <b className="poll-q"><I.chart size={15} />{poll.question}</b>
      <div className="poll-opts">
        {poll.options.map((o, i) => {
          const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
          return voted ? (
            <button key={i} className={'poll-bar' + (poll.voted === i ? ' mine' : '') + (o.votes === max && o.votes ? ' lead' : '')} disabled={busy} onClick={() => vote(poll.voted === i ? null : i)} title={poll.voted === i ? 'Отменить голос' : 'Переголосовать'}>
              <span className="poll-fill" style={{ width: pct + '%' }} />
              <span className="poll-t">{poll.voted === i ? <I.check size={13} /> : null}{o.text}</span>
              <span className="poll-p">{pct}%</span>
            </button>
          ) : (
            <button key={i} className="poll-opt" disabled={busy} onClick={() => vote(i)}>{o.text}</button>
          );
        })}
      </div>
      <span className="faint poll-n">{poll.total ? `${poll.total} ${plural(poll.total, 'голос', 'голоса', 'голосов')}` : 'Голосов пока нет'}{voted ? ' · нажми на свой вариант, чтобы отменить' : ''}</span>
    </div>
  );
}

/** Поля опроса: вопрос и 2–8 вариантов. value=null — опроса нет. */
export function PollFields({ value, onChange }: { value: PollInput | null; onChange: (v: PollInput | null) => void }) {
  if (!value) return <button type="button" className="c2-chip" onClick={() => onChange({ question: '', options: ['', ''] })}><I.chart size={14} />Опрос</button>;
  const setOpt = (i: number, t: string) => onChange({ ...value, options: value.options.map((o, j) => (j === i ? t : o)) });
  return (
    <div className="poll-edit">
      <div className="row" style={{ gap: 8 }}>
        <input className="field grow" value={value.question} maxLength={POLL_QUESTION_MAX} placeholder="Вопрос опроса" aria-label="Вопрос опроса" onChange={(e) => onChange({ ...value, question: e.target.value })} />
        <button type="button" className="btn ghost sm" onClick={() => onChange(null)} aria-label="Убрать опрос"><I.x size={14} /></button>
      </div>
      {value.options.map((o, i) => (
        <div key={i} className="row" style={{ gap: 8 }}>
          <input className="field grow" value={o} maxLength={POLL_OPTION_MAX} placeholder={`Вариант ${i + 1}`} aria-label={`Вариант ${i + 1}`} onChange={(e) => setOpt(i, e.target.value)} />
          {value.options.length > 2 ? <button type="button" className="btn ghost sm" onClick={() => onChange({ ...value, options: value.options.filter((_, j) => j !== i) })} aria-label="Убрать вариант"><I.x size={14} /></button> : null}
        </div>
      ))}
      {value.options.length < 8 ? <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ ...value, options: [...value.options, ''] })}><I.plus size={14} />Вариант</button> : null}
    </div>
  );
}
export const pollReady = (p: PollInput | null) => !p || (p.question.trim() && p.options.filter((o) => o.trim()).length >= 2);
export const pollPayload = (p: PollInput | null) => (p ? { question: p.question.trim(), options: p.options.map((o) => o.trim()).filter(Boolean) } : undefined);

/** Окно «Добавить опрос» к своей новости. */
export function PollDialog({ postId, onClose, onSaved }: { postId: number; onClose: () => void; onSaved: (p: Poll) => void }) {
  const [v, setV] = useState<PollInput | null>({ question: '', options: ['', ''] });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const save = async () => {
    if (!v || !pollReady(v)) return toast({ text: 'Нужен вопрос и хотя бы два варианта', kind: 'error' });
    setBusy(true);
    try { onSaved((await api.put<{ poll: Poll }>(`/api/news/${postId}/poll`, { poll: pollPayload(v) })).poll); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Modal onClose={onClose} label="Опрос" title="Опрос к новости" size="sm">
      <div className="col" style={{ gap: 12 }}>
        <PollFields value={v} onChange={(x) => setV(x ?? { question: '', options: ['', ''] })} />
        <span className="faint" style={{ fontSize: 13 }}>После первого голоса опрос изменить нельзя.</span>
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn ghost sm" onClick={onClose}>Отмена</button>
          <button className="btn primary sm" aria-busy={busy} onClick={save}>Сохранить</button>
        </div>
      </div>
    </Modal>
  );
}
