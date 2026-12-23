import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { Status } from '../../shared/types';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Poster, Skeleton, StatusChip, useLoad } from '../components/ui';
import { api } from '../lib/api';
import { plural } from '../lib/format';
import { GuidesList } from './Guides';
import { Select } from '../components/ds';

type F = { key: string; title: string; poster: string | null; from: number | null; to: number | null; genres: string[]; rating: number | null; count: number; kinds: string[] };
type Part = { id: number; url: string; title: string; year: number | null; kind: string | null; poster: string | null; note: string | null; mine: { status: Status; episode: number } | null };
const SIZES = [['', 'Все'], ['2-3', '2–3 части'], ['4-9', '4–9 частей'], ['10-', '10 и больше']] as const;
const years = (f: { from: number | null; to: number | null }) => (f.from ? (f.to && f.to !== f.from ? `${f.from}–${f.to}` : String(f.from)) : null);

export default function Franchises() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') === 'guides' ? 'guides' : 'all';
  const [q, setQ] = useState('');
  const size = sp.get('size') || '';
  const decade = sp.get('decade') || '';
  const r = useLoad(() => api.get<{ items: F[] }>('/api/franchises'), []);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const decades = useMemo(() => [...new Set((r.data?.items || []).map((f) => f.from && Math.floor(f.from / 10) * 10).filter(Boolean) as number[])].sort((a, b) => b - a), [r.data]);
  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    const [lo, hi] = size ? size.split('-').map((x) => (x ? Number(x) : Infinity)) : [0, Infinity];
    return (r.data?.items || []).filter((f) => (!s || f.title.toLowerCase().includes(s)) && f.count >= lo && f.count <= hi && (!decade || (f.from && Math.floor(f.from / 10) * 10 === Number(decade))));
  }, [r.data, q, size, decade]);
  return (
    <main className="wrap">
      <PageHead
        title="Франшизы"
        count={tab === 'all' && r.data ? items.length : undefined}
        side={
          <div className="seg" role="tablist" aria-label="Раздел">
            <button role="tab" aria-selected={tab === 'all'} onClick={() => set('tab', '')}>Порядок просмотра</button>
            <button role="tab" aria-selected={tab === 'guides'} onClick={() => set('tab', 'guides')}>Гайды по сериям</button>
          </div>
        }
      />
      {tab === 'guides' ? <GuidesList /> : (
        <>
          <div className="row filter-row">
            <label className="search-inline">
              <I.search size={15} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Название франшизы" aria-label="Поиск франшизы" />
            </label>
            <div className="seg" role="radiogroup" aria-label="Число частей">
              {SIZES.map(([v, l]) => <button key={v} role="radio" aria-checked={size === v} onClick={() => set('size', v)}>{l}</button>)}
            </div>
            <Select label="Десятилетие" size="sm" value={String(decade)} onChange={(v) => set('decade', v)} options={[{ value: '', label: 'Любые годы' }, ...decades.map((d) => ({ value: String(d), label: `${d}-е` }))]} />
          </div>
          {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
          <div className="grid3">
            {r.loading && !r.data ? Array.from({ length: 9 }, (_, i) => <Skeleton key={i} h={150} r={14} />) : null}
            {items.map((f) => (
              <Link key={f.key} to={'/franchises/' + f.key} className="hcard" style={{ gridTemplateColumns: '84px minmax(0, 1fr)' }}>
                <Poster src={f.poster} alt="" />
                <span className="col" style={{ gap: 6, minWidth: 0 }}>
                  <span className="ht">{f.title}</span>
                  <span className="hm">{[years(f), `${f.count} ${plural(f.count, 'часть', 'части', 'частей')}`].filter(Boolean).join(' · ')}</span>
                  <span className="hm">{f.kinds.join(', ')}</span>
                  {f.rating ? <span className="row x-rating" style={{ gap: 4, fontSize: 13, fontWeight: 600, marginTop: 'auto' }}><I.star size={12} style={{ color: 'var(--yellow)' }} />{f.rating.toFixed(1)}</span> : null}
                </span>
              </Link>
            ))}
          </div>
          {r.data && !items.length ? <div className="empty">Ничего не нашлось</div> : null}
        </>
      )}
    </main>
  );
}

export function FranchisePage() {
  const { key = '' } = useParams();
  const r = useLoad(() => api.get<{ franchise: Omit<F, 'count' | 'kinds'> & { parts: Part[] } }>('/api/franchises/' + encodeURIComponent(key)), [key]);
  const f = r.data?.franchise;
  const seen = f ? f.parts.filter((p) => p.mine?.status === 'completed').length : 0;
  return (
    <main className="wrap">
      <Link className="link" to="/franchises">Все франшизы</Link>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !f ? <Skeleton h={400} r={14} /> : null}
      {f ? (
        <>
          <PageHead title={f.title} count={[years(f), `${f.parts.length} ${plural(f.parts.length, 'часть', 'части', 'частей')}`, seen ? `просмотрено ${seen}` : null].filter(Boolean).join(' · ')} />
          <FranchiseTime fkey={f.key} />
          <ol className="order-list">
            {f.parts.map((p, i) => (
              <li key={p.id}>
                <span className="order-n">{i + 1}</span>
                <Link to={'/anime/' + p.url} className="hcard" style={{ gridTemplateColumns: '64px minmax(0, 1fr) auto', alignItems: 'center' }}>
                  <Poster src={p.poster} alt="" />
                  <span className="col" style={{ gap: 4, minWidth: 0 }}>
                    <span className="ht">{p.title}</span>
                    <span className="hm">{[p.kind, p.year, p.note].filter(Boolean).join(' · ')}</span>
                  </span>
                  {p.mine ? <StatusChip status={p.mine.status} episode={p.mine.episode} /> : null}
                </Link>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </main>
  );
}

type TPart = { id: number; kind: string | null; episodes: number; minutes: number; mine: { status: string; episode: number } | null };
const EXTRA = /^(OVA|ONA|Спешл|SP|Клип|ТВ-спешл)/i;
const hm = (min: number) => { const h = Math.floor(min / 60); return h ? `${h} ч${min % 60 ? ' ' + (min % 60) + ' мин' : ''}` : `${min} мин`; };
/** Калькулятор времени франшизы: всего, осталось тебе и дата финиша при выбранном темпе. */
function FranchiseTime({ fkey }: { fkey: string }) {
  const r = useLoad(() => api.get<{ parts: TPart[] }>('/api/franchises/' + encodeURIComponent(fkey) + '/time'), [fkey]);
  const [perDay, setPerDay] = useState(3);
  const [noExtras, setNoExtras] = useState(false);
  if (!r.data) return r.loading ? <Skeleton h={92} r={14} /> : null;
  const parts = r.data.parts.filter((p) => !(noExtras && p.kind && EXTRA.test(p.kind)));
  const total = parts.reduce((n, p) => n + p.episodes * p.minutes, 0);
  const eps = parts.reduce((n, p) => n + p.episodes, 0);
  const leftParts = parts.map((p) => {
    const seen = p.mine?.status === 'completed' ? p.episodes : Math.min(p.mine?.episode ?? 0, p.episodes);
    return { eps: p.episodes - seen, min: (p.episodes - seen) * p.minutes };
  });
  const leftEps = leftParts.reduce((n, x) => n + x.eps, 0), leftMin = leftParts.reduce((n, x) => n + x.min, 0);
  const days = Math.ceil(leftEps / perDay);
  const finish = new Date(Date.now() + days * 86400000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: days > 300 ? 'numeric' : undefined });
  if (!eps) return null;
  return (
    <section className="card pad fr-time">
      <div className="fr-time-row">
        <span><b>{eps}</b> {plural(eps, 'серия', 'серии', 'серий')}</span>
        <span><b>{hm(total)}</b> всего</span>
        {leftEps !== eps ? <span>осталось тебе <b>{hm(leftMin)}</b></span> : null}
      </div>
      <div className="fr-time-row">
        <label className="row" style={{ gap: 8 }}>
          <span className="muted">По</span>
          <select className="fr-sel" value={perDay} onChange={(e) => setPerDay(Number(e.target.value))} aria-label="Серий в день">
            {[1, 2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <span className="muted">{plural(perDay, 'серии', 'серии', 'серий')} в день</span>
        </label>
        <span>{leftEps ? <>— досмотришь за <b>{days} {plural(days, 'день', 'дня', 'дней')}</b>, к <b>{finish}</b></> : <b>Франшиза просмотрена целиком</b>}</span>
        <label className="row fr-chk"><input type="checkbox" checked={noExtras} onChange={(e) => setNoExtras(e.target.checked)} />без OVA и спешлов</label>
      </div>
    </section>
  );
}
