import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Status, Top100Item } from '../../shared/types';
import { STATUS_LABEL, yummyLink } from '../../shared/types';
import { ErrorBox, I, Poster, Skeleton, Switch, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { PageHead } from '../components/layout';
import { useAuth } from '../lib/auth';

type Item = Top100Item & { mine: { status: Status; episode: number } | null };

export default function Top100() {
  const { user } = useAuth();
  const toast = useToast();
  const r = useLoad(() => api.get<{ items: Item[] }>('/api/top100'), [user?.id]);
  const [hooks, setHooks] = useState(false);
  const [hide, setHide] = useState(false);
  const [genre, setGenre] = useState('');
  const [kind, setKind] = useState<'' | 'series' | 'movie'>('');
  const items = r.data?.items || [];
  const genres = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of items) for (const g of t.genres) if (!['Сёнэн', 'Сэйнэн', 'Сёдзё', 'Дзёсэй'].includes(g)) m.set(g, (m.get(g) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([g]) => g);
  }, [items]);
  const watched = (t: Item) => t.mine?.status === 'completed' || (!user && t.watched);
  const list = items.filter((t) => (!hooks || t.hooks === 'Да') && (!hide || !watched(t)) && (!genre || t.genres.includes(genre)) && (!kind || (kind === 'movie') === (t.type === 'п/ф')));

  const plan = async (t: Item) => {
    if (!user) return toast({ text: 'Войди, чтобы добавлять в планы', action: { label: 'Войти', run: () => (location.href = '/login?next=/top100') } });
    try {
      await api.put('/api/entries/' + t.id, { status: 'planned' });
      r.setData((d) => d && { items: d.items.map((x) => (x.id === t.id ? { ...x, mine: { status: 'planned', episode: 0 } } : x)) });
      toast(`«${t.title}» в планах`);
    } catch (e: any) { toast(e.message); }
  };

  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <PageHead title="Топ-100" count={r.data ? list.length : null} side={
        <div className="seg" role="tablist" aria-label="Тип">
          {([['', 'Все'], ['series', 'Сериалы'], ['movie', 'Фильмы']] as const).map(([v, l]) => <button key={v} role="tab" aria-selected={kind === v} onClick={() => setKind(v)}>{l}</button>)}
        </div>
      } />
      <div className="col" style={{ gap: 16 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="switch-btn" aria-pressed={hooks} onClick={() => setHooks(!hooks)}><Switch on={hooks} />Цепляет сразу</button>
          <button className="switch-btn" aria-pressed={hide} onClick={() => setHide(!hide)}><Switch on={hide} />Без просмотренных</button>
          <span style={{ width: 1, height: 24, background: 'var(--line)', margin: '0 6px' }} />
          <button className="pill-toggle" aria-pressed={!genre} onClick={() => setGenre('')}>Все</button>
          {genres.map((g) => <button key={g} className="pill-toggle" aria-pressed={genre === g} onClick={() => setGenre(genre === g ? '' : g)}>{g}</button>)}
        </div>
        {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
        <ol className="grid2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {r.loading && !r.data ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={190} r={14} />) : null}
          {list.map((t) => (
            <li key={t.id} className="hcard" style={{ gridTemplateColumns: '100px minmax(0, 1fr)', height: '100%' }}>
              <Link to={'/anime/' + t.url} className="pz" style={{ position: 'relative', borderRadius: 10 }} tabIndex={-1} aria-hidden="true">
                <Poster src={t.poster} alt="" />
                <span className="chip badge-l" style={{ background: t.rank <= 10 ? 'var(--accent)' : '#000000b3', color: '#fff' }}>#{t.rank}</span>
              </Link>
              <div className="col" style={{ gap: 6, minWidth: 0 }}>
                <Link to={'/anime/' + t.url} className="ht">{t.title}</Link>
                <span className="hm">{[t.type, t.year, t.episodes, t.genres.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}</span>
                <span className="row" style={{ gap: 10, fontSize: 13 }}>
                  <span className="row" style={{ gap: 4, fontWeight: 700 }}><I.star size={12} style={{ color: 'var(--yellow)' }} />{t.mal.toFixed(2)}</span>
                  <span style={{ color: t.hooks === 'Да' ? 'var(--green)' : 'var(--muted-2)', fontWeight: 600 }}>{t.hooks === 'Да' ? 'Цепляет сразу' : t.hooks === 'Средне' ? 'Раскачивается' : 'Раскачивается долго'}</span>
                </span>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-2)', lineHeight: 1.45 }}>{t.why}</p>
                <div className="row" style={{ gap: 6, marginTop: 'auto', paddingTop: 4 }}>
                  <a className="btn primary xs" href={yummyLink(t.url)} target="_blank" rel="noreferrer" aria-label={'Смотреть «' + t.title + '» на Yummy Anime'}><I.play size={11} />Смотреть</a>
                  {t.mine ? (
                    <span className="chip outline">{STATUS_LABEL[t.mine.status]}{t.mine.status === 'watching' ? ` · ${t.mine.episode}` : ''}</span>
                  ) : watched(t) ? (
                    <span className="chip green">Просмотрено</span>
                  ) : (
                    <button className="btn ghost xs" onClick={() => plan(t)}><I.plus size={11} />В планы</button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
        {r.data && !list.length ? <div className="empty">Ничего нет</div> : null}
      </div>
    </main>
  );
}
