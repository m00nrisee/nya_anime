import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Report, ReportItem } from '../../shared/types';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { PageHead, SecHead } from '../components/layout';
import { fmtDate } from '../lib/format';

const GROUPS: [ReportItem['group'], string, string][] = [
  ['continuation', 'Продолжения', ''],
  ['taste', 'Под твой вкус', ''],
  ['popular', 'Самое ожидаемое', ''],
];

export default function Reports() {
  const toast = useToast();
  const r = useLoad(() => api.get<{ items: Report[]; decisions: Record<number, 'track' | 'skip'> }>('/api/reports'), []);
  const [idx, setIdx] = useState(0);
  const [dec, setDec] = useState<Record<number, 'track' | 'skip' | null>>({});
  const [building, setBuilding] = useState(false);
  const reports = r.data?.items || [];
  const rep = reports[idx];
  const decisions: Record<number, 'track' | 'skip' | null> = { ...(r.data?.decisions || {}), ...dec };

  const decide = async (id: number, d: 'track' | 'skip' | null) => {
    setDec((x) => ({ ...x, [id]: d }));
    try {
      await api.post('/api/decisions', { animeId: id, decision: d });
      if (d === 'track') toast('Добавлено в планы. Напомним в Telegram, когда выйдет.');
    } catch (e: any) { toast(e.message); }
  };
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      const x = await api.post<{ sent: number }>('/api/reports/send');
      toast(x.sent ? `Отправлено в Telegram: ${x.sent}` : 'Новых анонсов нет, бот так и написал');
      r.reload();
    } catch (e: any) { toast(e.message); } finally { setSending(false); }
  };
  const build = async () => {
    setBuilding(true);
    try { await api.post('/api/reports/build'); setIdx(0); r.reload(); toast('Отчёт собран'); } catch (e: any) { toast(e.message); } finally { setBuilding(false); }
  };

  return (
    <main className="wrap col" style={{ gap: 28, paddingBottom: 64 }}>
      <PageHead
        title="Сводка недели"
        count={rep ? fmtDate(rep.createdAt) : null}
        side={
          <>
            <button className="btn ghost sm" disabled={building} onClick={build}><I.refresh size={14} />{building ? 'Собираю…' : 'Собрать'}</button>
            <button className="btn ghost sm" disabled={sending} onClick={send}><I.send size={14} />{sending ? 'Отправляю…' : 'В Telegram'}</button>
          </>
        }
      />
      {reports.length > 1 ? (
        <div className="seg" role="tablist" aria-label="Недели" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
          {reports.slice(0, 6).map((x, i) => (
            <button key={x.id} role="tab" aria-selected={i === idx} onClick={() => setIdx(i)} >{i === 0 ? 'Эта неделя' : 'Неделя от ' + fmtDate(x.createdAt)}</button>
          ))}
        </div>
      ) : null}
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={400} r={22} /> : null}
      {r.data && !rep ? (
        <div className="empty">
          Отчётов ещё не было
          <div style={{ marginTop: 14 }}><button className="btn primary sm" disabled={building} onClick={build}>{building ? 'Собираю…' : 'Собрать отчёт'}</button></div>
        </div>
      ) : null}
      {rep ? GROUPS.map(([g, title]) => {
        const list = rep.items.filter((x) => x.group === g);
        if (!list.length) return null;
        return (
          <section key={g} className="sec">
            <SecHead title={title} count={list.length} />
            <div className="grid2">
              {list.map((a) => {
                const v = decisions[a.id];
                return (
                  <article key={a.id} className="hcard" style={{ gridTemplateColumns: '84px minmax(0, 1fr)', height: '100%', opacity: v === 'skip' ? 0.55 : 1 }}>
                    <Link to={'/anime/' + a.url} className="pz" style={{ borderRadius: 10 }} tabIndex={-1} aria-hidden="true"><Poster src={a.poster} alt="" /></Link>
                    <div className="col grow" style={{ gap: 6 }}>
                      <Link to={'/anime/' + a.url} className="ht">{a.title}</Link>
                      <span className="hm">{[a.kind, a.year, a.genres.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}</span>
                      <span style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.45 }}>{a.history || a.why}</span>
                      <div className="row" style={{ gap: 6, marginTop: 'auto', paddingTop: 4 }}>
                        {v ? (
                          <>
                            <span style={{ fontSize: 13, fontWeight: 600, color: v === 'track' ? 'var(--green)' : 'var(--faint)' }}>{v === 'track' ? 'Отслеживаешь' : 'Пропущено'}</span>
                            <button className="link" style={{ fontSize: 13, color: 'var(--muted-2)' }} onClick={() => decide(a.id, null)}>Передумал</button>
                          </>
                        ) : (
                          <>
                            <button className="btn primary xs" onClick={() => decide(a.id, 'track')}>Следить</button>
                            <button className="btn ghost xs" onClick={() => decide(a.id, 'skip')}>Пропустить</button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      }) : null}
    </main>
  );
}
