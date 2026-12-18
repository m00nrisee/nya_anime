import { Link, useNavigate } from 'react-router-dom';
import type { PlatformRecommendations } from '../../shared/platform';
import { signalLabel } from '../lib/platform';
import '../pages/platform.css';
import { api } from '../lib/api';
import { ErrorBox, I, Poster, Skeleton, useLoad } from './ui';
import './personal.css';

export function PersonalHome() {
  const rec=useLoad(()=>api.get<PlatformRecommendations>('/api/personal/recommendations'),[]);
  const navigate=useNavigate();
  const choices=rec.data?.items??[];
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{rec.data?.personalized ? 'Рекомендации для тебя' : 'Что посмотреть'}</h2>
        <span className="sub">{rec.data?.community ? 'по твоим оценкам, жанрам и зрителям с похожим вкусом' : rec.data?.personalized ? 'по твоим оценкам и жанрам' : 'популярное, которого нет в твоём списке'}</span>
        <button className="link" style={{ marginLeft: 'auto' }} disabled={!choices.length} onClick={() => navigate('/anime/' + choices[Math.floor(Math.random() * choices.length)].anime.url)}>Случайное аниме</button>
      </div>
      {rec.error ? <ErrorBox text={rec.error} retry={rec.reload} /> : null}
      {rec.data && !choices.length ? <div className="empty dashed">Новых рекомендаций пока нет. <Link to="/catalog" className="link">Открыть каталог</Link></div> : null}
      <div className="grid6">
        {rec.loading && !rec.data ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={300} r={8} />) : null}
        {choices.slice(0, 6).map((item) => {
          const { anime, reason } = item;
          const signal = signalLabel(item);
          return (
            <Link className="tile" key={anime.id} to={'/anime/' + anime.url}>
              <span className="tile-case">
                <Poster src={anime.poster} alt={'Постер «' + anime.title + '»'} />
                {anime.rating ? <span className="tile-tr tag-dark"><I.star size={11} style={{ color: 'var(--st-paused)' }} />{anime.rating.toFixed(1)}</span> : null}
                {signal ? <span className="tile-tl tag-dark">{signal}</span> : null}
              </span>
              <span className="tile-title clamp2">{anime.title}</span>
              <span className="tile-meta clamp2">{reason}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
