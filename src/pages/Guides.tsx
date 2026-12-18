import { Link } from 'react-router-dom';
import { ErrorBox, Poster, Skeleton, useLoad } from '../components/ui';
import { api } from '../lib/api';
import { PageHead } from '../components/layout';
import { plural } from '../lib/format';
import { listIncomplete, listVisible, partialText, type GuideFlags } from '../lib/guideStatus';

type G = GuideFlags & { animeId: number; title: string | null; poster: string | null; url: string | null; total: number | null; arcs: number; fillers: number; order?: number; source: string; updatedAt: number };

export default function Guides() {
  const r = useLoad(() => api.get<{ items: G[] }>('/api/guides'), []);
  // Неполные гайды (incomplete/aiPending с сервера) больше не пропадают из списка, а идут после готовых с пометкой (BUG-003)
  const visible = (r.data?.items || []).filter(listVisible);
  const items = [...visible.filter((g) => !listIncomplete(g)), ...visible.filter(listIncomplete)];
  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <PageHead title="Гайды" count={r.data ? items.length : null} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      <div className="grid3">
        {r.loading && !r.data ? [0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} h={150} r={14} />) : null}
        {items.map((g) => (
          <Link key={g.animeId} to={'/anime/' + g.url} className="hcard" style={{ gridTemplateColumns: '80px minmax(0, 1fr)', height: '100%' }}>
            <Poster src={g.poster} alt="" />
            <span className="col" style={{ gap: 6, minWidth: 0 }}>
              <span className="ht">{g.title}</span>
              <span className="hm">
                {[g.total ? `${g.total} ${plural(g.total, 'серия', 'серии', 'серий')}` : null, g.arcs ? `${g.arcs} ${plural(g.arcs, 'арка', 'арки', 'арок')}` : null, g.fillers ? `${g.fillers} можно пропустить` : null, !g.arcs && (g.order ?? 0) > 1 ? `${g.order} ${plural(g.order!, 'часть', 'части', 'частей')}` : null].filter(Boolean).join(' · ')}
              </span>
              <span className="row" style={{ gap: 6, marginTop: 'auto', flexWrap: 'wrap' }}>
                <span className="chip">{g.source === 'archive' ? 'Проверенный' : g.source === 'ai' ? 'Автоматический' : 'MyAnimeList'}</span>
                {listIncomplete(g) ? <span className="chip" title={partialText(g.missing?.length ? g.missing : null)} style={{ color: 'var(--yellow)' }}>Неполный</span> : null}
              </span>
            </span>
          </Link>
        ))}
      </div>
      {r.data && !items.length ? <div className="empty">Гайдов пока нет. Открой длинный тайтл — гайд соберётся сам.</div> : null}
    </main>
  );
}
