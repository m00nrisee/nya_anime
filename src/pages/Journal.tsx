import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { JournalItem } from '../../shared/importing';
import { STATUS_LABEL, type Status } from '../../shared/types';
import { HISTORY_TABS, PageHead, TabLinks } from '../components/layout';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { hhmm } from '../lib/format';
import { dayLabel, groupByDay } from '../lib/platform';
import { dayOf } from '../lib/zone';

type Page = { items: JournalItem[]; nextCursor: number | null };
const ACTION: Record<JournalItem['action'], { label: string; cls: string }> = {
  add: { label: 'Добавлено', cls: 'j-add' }, status: { label: 'Статус', cls: 'j-status' }, episode: { label: 'Серии', cls: 'j-ep' },
  score: { label: 'Оценка', cls: 'j-score' }, favorite: { label: 'Избранное', cls: 'j-fav' }, remove: { label: 'Удалено', cls: 'j-del' },
  restore: { label: 'Возвращено', cls: 'j-add' }, import: { label: 'Импорт', cls: 'j-imp' }, clear: { label: 'Очистка списка', cls: 'j-del' },
};
const st = (s: unknown) => (typeof s === 'string' && s in STATUS_LABEL ? STATUS_LABEL[s as Status] : '—');

function describe(j: JournalItem): React.ReactNode {
  const b = j.before, a = j.after;
  switch (j.action) {
    case 'add': return <>в список «{st(a?.status)}»{a?.episode ? `, ${a.episode} сер.` : ''}</>;
    case 'status': return <>{st(b)} <I.right size={11} /> <b>{st(a)}</b></>;
    case 'episode': return <>{b} <I.right size={11} /> <b>{a}-я серия</b></>;
    case 'score': return <>{b ?? 'без оценки'} <I.right size={11} /> <b>{a ?? 'без оценки'}</b></>;
    case 'favorite': return a ? 'добавлено в избранное' : 'убрано из избранного';
    case 'import': return <>«{st(a?.status)}», {a?.episode ?? 0} сер.{a?.score ? `, оценка ${a.score}` : ''}</>;
    case 'restore': return <>снова в списке «{st(a?.status)}»</>;
    case 'remove': case 'clear': return <>был(о) в «{st(b?.status)}»{b?.episode ? `, ${b.episode} сер.` : ''}</>;
  }
}

/** Журнал изменений списков: что, когда и как менялось; удалённое можно вернуть. */
export default function Journal() {
  const r = useLoad(() => api.get<Page>('/api/journal'), []);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const more = async () => {
    if (!r.data?.nextCursor) return;
    setBusy(true);
    try { const n = await api.get<Page>('/api/journal?before=' + r.data.nextCursor); r.setData((d) => d && { items: [...d.items, ...n.items], nextCursor: n.nextCursor }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  const restore = async (j: JournalItem) => {
    try { await api.post(`/api/journal/${j.id}/restore`); toast({ text: `«${j.anime.title}» снова в трекере`, kind: 'success' }); r.reload(); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  const groups = groupByDay((r.data?.items ?? []).map((x) => ({ ...x, day: dayOf(x.at) })));
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 900, paddingBottom: 64 }}>
      <PageHead title="История" side={<TabLinks label="История" tabs={HISTORY_TABS} />} />
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>Все изменения в твоих списках: добавления, статусы, серии, оценки, импорт и удаления. Удалённые тайтлы можно вернуть.</p>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={240} r={16} /> : null}
      {r.data && !r.data.items.length ? <div className="c2-empty"><I.clock size={24} /><b>Журнал пуст</b><span>Изменения в трекере начнут записываться отсюда</span></div> : null}
      {groups.map((g) => (
        <section key={g.day} className="col" style={{ gap: 8 }}>
          <h2 className="nt-day">{dayLabel(g.day)}</h2>
          {g.items.map((j) => (
            <div key={j.id} className={'j-row ' + ACTION[j.action].cls}>
              <Poster src={j.anime.poster} alt="" style={{ width: 36, height: 50, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }} />
              <div className="grow col" style={{ gap: 3, minWidth: 0 }}>
                {j.anime.url ? <Link className="pl-title" title={j.anime.title} to={'/anime/' + j.anime.url}>{j.anime.title}</Link> : <b>{j.anime.title}</b>}
                <span className="j-desc"><span className="j-tag">{ACTION[j.action].label}</span>{describe(j)}</span>
              </div>
              {j.restorable ? <button className="btn ghost sm" onClick={() => restore(j)}><I.refresh size={13} />Вернуть</button> : null}
              <span className="faint" style={{ fontSize: 13 }}>{hhmm(j.at)}</span>
            </div>
          ))}
        </section>
      ))}
      {r.data?.nextCursor ? <button className="btn ghost" style={{ alignSelf: 'center' }} aria-busy={busy} onClick={more}>Показать ещё</button> : null}
    </main>
  );
}
