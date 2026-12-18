import { Link } from 'react-router-dom';
import type { AnimeCard, Status } from '../../shared/types';
import { yummyLink } from '../../shared/types';
import { I, Poster, StatusChip } from './ui';

export type Mine = { status: Status; episode: number } | null;

export const metaLine = (a: Pick<AnimeCard, 'kind' | 'year' | 'episodes' | 'genres'>, genres = 1) =>
  [a.kind, a.year, a.episodes?.count ? `${a.episodes.count} эп.` : null, ...a.genres.slice(0, genres)].filter(Boolean).join(' · ');

/** Карточка для сетки: постер как коробка на полке, на углу — стикер твоего статуса. */
export function AnimeTile({ a, mine }: { a: AnimeCard; mine?: Mine }) {
  const total = a.episodes?.count || a.episodes?.aired || 0;
  return (
    <Link to={'/anime/' + a.url} className="tile">
      <span className="tile-case">
        <Poster src={a.poster} alt={'Постер «' + a.title + '»'} />
        {mine ? (
          <span className="tile-tl"><StatusChip status={mine.status} episode={mine.status === 'watching' ? mine.episode : undefined} /></span>
        ) : null}
        {a.rating ? (
          <span className="tile-tr tag-dark"><I.star size={11} style={{ color: 'var(--st-paused)' }} />{a.rating.toFixed(1)}</span>
        ) : null}
        {mine?.status === 'watching' && total ? (
          <span className="tile-progress"><i style={{ width: `${Math.min(100, (mine.episode / total) * 100)}%` }} /></span>
        ) : null}
      </span>
      <span className="tile-title clamp2">{a.title}</span>
      <span className="tile-meta">{metaLine(a)}</span>
    </Link>
  );
}

/** Строка для списка. */
export function AnimeRow({ a, mine, extra }: { a: AnimeCard; mine?: Mine; extra?: React.ReactNode }) {
  return (
    <div className="case-row" style={{ gridTemplateColumns: '56px minmax(0,1fr) auto auto auto' }}>
      <Link to={'/anime/' + a.url} className="pz" style={{ borderRadius: 6 }}>
        <Poster src={a.poster} alt="" />
      </Link>
      <div className="col" style={{ gap: 3, minWidth: 0 }}>
        <Link to={'/anime/' + a.url} className="ellipsis" style={{ fontWeight: 600, fontSize: 15.5 }}>{a.title}</Link>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{metaLine(a, 3)}</span>
        {extra}
      </div>
      {a.rating ? <span className="row" style={{ gap: 4, fontWeight: 700, width: 56 }}><I.star size={13} style={{ color: 'var(--st-paused)' }} />{a.rating.toFixed(1)}</span> : <span />}
      {mine ? <StatusChip status={mine.status} episode={mine.status === 'watching' ? mine.episode : undefined} /> : <span />}
      <a className="btn primary" href={yummyLink(a.url)} target="_blank" rel="noreferrer" aria-label={'Смотреть «' + a.title + '» на Yummy Anime'} style={{ width: 38, height: 38, padding: 0 }}><I.play size={15} /></a>
    </div>
  );
}
