import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { AnimeCard, Status } from '../../shared/types';
import { PageHead, PCard } from '../components/layout';
import { ErrorBox, I, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { plural } from '../lib/format';

type Item = AnimeCard & { votes: number; voted: boolean; mine: Status | null };
type Nav = { year: number; season: number; label: string };
type Resp = { year: number; season: number; key: string; label: string; current: boolean; prev: Nav; next: Nav | null; items: Item[] };

/** Гид по сезону: всё, что выходит в сезон, и голоса сообщества «буду смотреть». */
export default function Season() {
  const [sp, setSp] = useSearchParams();
  const y = sp.get('y'), s = sp.get('s');
  const r = useLoad(() => api.get<Resp>('/api/season' + (y && s ? `?y=${y}&s=${s}` : '')), [y, s]);
  const [only, setOnly] = useState<'all' | 'tv' | 'new'>('all');
  const { user } = useAuth();
  const toast = useToast();
  const d = r.data;
  const vote = async (a: Item) => {
    if (!user) return toast({ text: 'Войди, чтобы голосовать', action: { label: 'Войти', run: () => (location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search)) } });
    const on = !a.voted;
    r.setData((x) => x && { ...x, items: x.items.map((i) => (i.id === a.id ? { ...i, voted: on, votes: i.votes + (on ? 1 : -1) } : i)) });
    try {
      const res = await api.put<{ votes: number; voted: boolean }>('/api/season/vote', { animeId: a.id, season: d!.key, on });
      r.setData((x) => x && { ...x, items: x.items.map((i) => (i.id === a.id ? { ...i, ...res } : i)) });
    } catch (e: any) { r.reload(); toast({ text: e.message, kind: 'error' }); }
  };
  const go = (n: Nav) => setSp({ y: String(n.year), s: String(n.season) });
  const items = (d?.items ?? []).filter((a) => only === 'all' || (only === 'tv' ? a.kindAlias === 'tv' : !a.mine));
  const leaders = d ? [...d.items].filter((a) => a.votes > 0).slice(0, 3) : [];
  return (
    <main className="wrap col" style={{ gap: 20, paddingBottom: 64 }}>
      <PageHead title={d ? `Сезон: ${d.label}` : 'Гид по сезону'} count={d ? `${d.items.length} ${plural(d.items.length, 'тайтл', 'тайтла', 'тайтлов')}` : undefined}
        side={d ? (
          <div className="row" style={{ gap: 6 }}>
            <button className="btn ghost sm" onClick={() => go(d.prev)}><I.left size={14} />{d.prev.label}</button>
            {d.next ? <button className="btn ghost sm" onClick={() => go(d.next!)}>{d.next.label}<I.right size={14} /></button> : null}
          </div>
        ) : undefined} />
      <p className="muted" style={{ margin: 0, maxWidth: 720 }}>Отмечай «Буду смотреть» — тайтлы с наибольшим числом голосов сообщества поднимаются наверх. Остальные — по популярности.</p>
      {leaders.length ? (
        <div className="season-lead">
          {leaders.map((a, i) => <Link key={a.id} to={'/anime/' + a.url} className="season-lead-i"><b>{i + 1}</b><span className="ellipsis">{a.title}</span><span className="faint">{a.votes} {plural(a.votes, 'голос', 'голоса', 'голосов')}</span></Link>)}
        </div>
      ) : null}
      <div className="seg seg-chips" role="radiogroup" aria-label="Фильтр">
        {([['all', 'Все'], ['tv', 'Только сериалы'], ['new', 'Нет в моём списке']] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={only === k} onClick={() => setOnly(k)}>{l}</button>)}
      </div>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !d ? <Skeleton h={360} r={14} /> : null}
      {d && !items.length ? <div className="c2-empty"><I.calendar size={26} /><b>Пока пусто</b><span>Для этого сезона ещё нет тайтлов в базе.</span></div> : null}
      <div className="grid6">
        {items.map((a) => (
          <PCard key={a.id} to={'/anime/' + a.url} poster={a.poster} title={a.title}
            meta={[a.kind, a.status].filter(Boolean).join(' · ')}
            badge={a.votes ? <><I.heartFill size={11} />{a.votes}</> : undefined}
            actions={<button className={'btn sm ' + (a.voted ? 'primary' : 'ghost')} aria-pressed={a.voted} onClick={() => vote(a)}>{a.voted ? <><I.check size={13} />Буду смотреть</> : <><I.plus size={13} />Буду смотреть</>}</button>} />
        ))}
      </div>
    </main>
  );
}
