import { Link } from 'react-router-dom';
import { PageHead } from '../components/layout';
import { ErrorBox, Skeleton, useLoad } from '../components/ui';
import { api } from '../lib/api';

type G = { id: number; title: string; posters: string[] };

export default function Genres() {
  const r = useLoad(() => api.get<{ items: G[] }>('/api/genres/overview'), []);
  return (
    <main className="wrap">
      <PageHead title="Жанры" count={r.data?.items.length} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      <div className="grid4">
        {r.loading && !r.data ? Array.from({ length: 12 }, (_, i) => <Skeleton key={i} h={150} r={14} />) : null}
        {r.data?.items.map((g) => (
          <Link key={g.id} to={'/catalog?genres=' + g.id} className="genre-tile">
            <span className="genre-art" aria-hidden="true">
              {g.posters.map((p, i) => <img key={i} src={p} alt="" loading="lazy" />)}
            </span>
            <span className="genre-name">{g.title}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
