import { useNavigate } from 'react-router-dom';
import type { PlatformRecommendations } from '../../shared/platform';
import { signalLabel } from '../lib/platform';
import '../pages/platform.css';
import { api } from '../lib/api';
import { ErrorBox, I, Skeleton, useLoad } from './ui';
import { PCard, SecHead } from './layout';
import './personal.css';

/** Рекомендации на главной: ряд карточек, причина — одной строкой. */
export function PersonalHome() {
  const rec = useLoad(() => api.get<PlatformRecommendations>('/api/personal/recommendations'), []);
  const navigate = useNavigate();
  const choices = rec.data?.items ?? [];
  if (rec.data && !choices.length) return null;
  return (
    <section className="sec">
      <SecHead
        title={rec.data?.personalized ? 'Для тебя' : 'Что посмотреть'}
        to="/catalog"
        side={
          <button className="btn ghost sm" disabled={!choices.length} onClick={() => navigate('/anime/' + choices[Math.floor(Math.random() * choices.length)].anime.url)}>
            Случайное
          </button>
        }
      />
      {rec.error ? <ErrorBox text={rec.error} retry={rec.reload} /> : null}
      {rec.loading && !rec.data ? <Skeleton h={320} r={14} /> : null}
      <div className="grid6">
        {choices.slice(0, 6).map((item) => {
          const { anime, reason } = item;
          const signal = signalLabel(item);
          return (
            <PCard
              key={anime.id}
              to={'/anime/' + anime.url}
              poster={anime.poster}
              title={anime.title}
              badge={anime.rating ? <><I.star size={12} style={{ color: 'var(--yellow)' }} />{anime.rating.toFixed(1)}</> : null}
              badgeL={signal ? <span className="chip white badge-l">{signal}</span> : null}
              meta={reason}
            />
          );
        })}
      </div>
    </section>
  );
}
