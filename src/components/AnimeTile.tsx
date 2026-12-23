import { Link } from 'react-router-dom';
import type { AnimeCard, Status } from '../../shared/types';
import { STATUS_LABEL } from '../../shared/types';
import { watchLink } from '../lib/watchLink';
import { I, Poster, StatusChip } from './ui';
import { PCard } from './layout';
import { usePrefs } from '../lib/prefs';
import { isExtra } from '../lib/filters';

export type Mine = { status: Status; episode: number } | null;

export const metaLine = (a: Pick<AnimeCard, 'kind' | 'year' | 'episodes' | 'genres'>, genres = 1) =>
  [a.kind, a.year, a.episodes?.count ? `${a.episodes.count} сер.` : null, ...a.genres.slice(0, genres)].filter(Boolean).join(', ');

/** Мой статус на постере: спокойная тёмная метка, цветом выделено только то, что смотрю сейчас. */
const StatusPill = ({ mine }: { mine: NonNullable<Mine> }) => (
  <span className={'chip badge-l' + (mine.status === 'watching' ? ' red' : '')}>
    {mine.status === 'watching' && mine.episode ? `Смотрю, ${mine.episode}-я` : STATUS_LABEL[mine.status]}
  </span>
);

/** Карточка для сетки: постер с оценкой и моим статусом, полное название. */
export function AnimeTile({ a, mine }: { a: AnimeCard; mine?: Mine }) {
  const prefs = usePrefs();
  // «Без OVA и спешлов»: прячем, если тайтла нет в моих списках
  if (prefs.hideExtras && !mine && isExtra(a.kind)) return null;
  const total = a.episodes?.count || a.episodes?.aired || 0;
  return (
    <PCard
      to={'/anime/' + a.url}
      poster={a.poster}
      title={a.title}
      badge={a.rating ? <span className="x-rating row" style={{ gap: 4 }}><I.star size={12} style={{ color: 'var(--yellow)' }} />{a.rating.toFixed(1)}</span> : null}
      badgeL={mine ? <StatusPill mine={mine} /> : null}
      progress={mine?.status === 'watching' && total ? mine.episode / total : undefined}
      meta={metaLine(a)}
    />
  );
}

/** Горизонтальная карточка для списка, как в каталоге AniLiberty. */
export function AnimeRow({ a, mine, extra }: { a: AnimeCard; mine?: Mine; extra?: React.ReactNode }) {
  return (
    <article className="hcard">
      <Link to={'/anime/' + a.url} className="pz" style={{ position: 'relative', borderRadius: 10 }} tabIndex={-1} aria-hidden="true">
        <Poster src={a.poster} alt="" />
        {a.rating ? <span className="chip badge x-rating"><I.star size={12} style={{ color: 'var(--yellow)' }} />{a.rating.toFixed(1)}</span> : null}
      </Link>
      <div className="col" style={{ gap: 6, minWidth: 0 }}>
        <Link to={'/anime/' + a.url} className="ht">{a.title}</Link>
        <span className="hm">{[a.kind, a.year, a.status, a.episodes?.count ? `${a.episodes.count} сер.` : null].filter(Boolean).join(', ')}</span>
        {a.genres.length ? <span className="hm">{a.genres.slice(0, 5).join(', ')}</span> : null}
        {extra}
        <div className="row" style={{ gap: 6, marginTop: 6 }}>
          <Link className="btn primary xs" to={watchLink(a.url)} aria-label={'Смотреть «' + a.title + '»'}><I.play size={11} />Смотреть</Link>
          {mine ? <StatusChip status={mine.status} /> : null}
        </div>
      </div>
      <span />
    </article>
  );
}
