// Дополнительные блоки главной: новости с обложками, рецензии, анонсы, сезон, персонаж недели, челленджи.
// Блок без данных не показывается (кроме загрузки), чтобы главная не пестрела пустыми рамками.
import { Link } from 'react-router-dom';
import type { AnimeCard } from '../../shared/types';
import type { NewsPage, NewsPost } from '../../shared/news';
import { KIND_LABEL, OFFICIAL_TAGS } from '../../shared/news';
import type { CharWeekPage } from '../../shared/fun';
import type { ChallengeProgress } from '../../shared/communityPlus';
import { api, qs } from '../lib/api';
import { ago, plural } from '../lib/format';
import { teaser } from '../lib/teaser';
import { cleanText } from '../lib/filters';
import { ErrorBox, I, Poster, Skeleton, useLoad } from './ui';
import { PCard, SecHead } from './layout';
import { ChallengeIcon, FI } from './funIcons';

const Sk = ({ n = 6, h = 300 }: { n?: number; h?: number }) => <div className="grid6">{Array.from({ length: n }, (_, k) => <Skeleton key={k} h={h} r={14} />)}</div>;

/** Последние публикации двух видов, по дате. */
async function latest(kinds: string[], limit: number) {
  const pages = await Promise.all(kinds.map((k) => api.get<NewsPage>('/api/news' + qs({ kind: k, limit }))));
  return pages.flatMap((p) => p.items).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
}

function PostTile({ n }: { n: NewsPost }) {
  const label = n.kind === 'official' && n.tag ? OFFICIAL_TAGS[n.tag] : KIND_LABEL[n.kind];
  return (
    <Link to={'/news/' + n.id} className={'hn-card k-' + n.kind + (n.cover ? '' : ' no-cover')}>
      {n.cover ? <img className="hn-cover" src={n.cover} alt="" loading="lazy" decoding="async" />
        : n.anime?.poster ? <Poster className="hn-cover hn-poster" src={n.anime.poster} alt="" /> : <span className="hn-cover hn-blank" aria-hidden="true"><I.megaphone size={26} /></span>}
      <span className="hn-body">
        <span className="hn-meta"><span className={'news-kind k-' + n.kind}>{label}</span>{n.kind === 'review' && n.score ? <b className="hn-score">{n.score}/10</b> : null}<span className="faint">{ago(n.createdAt)}</span></span>
        <b className="hn-title clamp2">{n.title}</b>
        <span className="hn-text">{teaser(cleanText(n.body))}</span>
        <span className="hn-by faint ellipsis">{n.author.displayName}{n.anime ? ' · ' + n.anime.title : ''}</span>
      </span>
    </Link>
  );
}

function PostsBlock({ kinds, title, icon, to, tone, note }: { kinds: string[]; title: string; icon: React.ReactNode; to: string; tone?: 'amber' | 'violet' | 'blue' | 'green'; note: string }) {
  const r = useLoad(() => latest(kinds, 4), [kinds.join()]);
  if (r.data && !r.data.length) return null;
  return (
    <section className="sec">
      <SecHead icon={icon} tone={tone} title={title} to={to} side={<span className="sec-note">{note}</span>} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Sk n={4} h={250} /> : null}
      {r.data ? <div className="hn-grid">{r.data.map((n) => <PostTile key={n.id} n={n} />)}</div> : null}
    </section>
  );
}

/** «Новости»: официальные и новости зрителей, свежие сверху, с обложками. */
export const NewsBlock = () => <PostsBlock kinds={['official', 'news']} title="Новости" icon={<I.megaphone size={16} />} tone="amber" to="/news" note="От команды сайта и зрителей" />;
export const ReviewsBlock = () => <PostsBlock kinds={['review', 'article']} title="Рецензии и статьи" icon={<I.pen size={16} />} tone="violet" to="/news?tab=review" note="Свежие мнения зрителей" />;

/** Анонсы: что скоро выйдет, по популярности. */
export function AnnouncesRow() {
  const r = useLoad(() => api.get<{ items: AnimeCard[] }>('/api/anime/catalog' + qs({ sort: 'popular', status: 'announcement', limit: 12 })), []);
  if (r.data && !r.data.items.length) return null;
  return (
    <section className="sec">
      <SecHead icon={<I.clock size={16} />} tone="blue" title="Анонсы" to="/catalog/announces" side={<span className="sec-note">Скоро выйдут</span>} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Sk /> : null}
      <div className="hscroll" role="list">
        {(r.data?.items || []).map((a) => (
          <div role="listitem" key={a.id} className="hscroll-item">
            <PCard to={'/anime/' + a.url} poster={a.poster} title={a.title} meta={[a.kind, a.year].filter(Boolean).join(' · ')} badgeL={<span className="chip badge-l">Анонс</span>} />
          </div>
        ))}
      </div>
    </section>
  );
}

type SeasonResp = { label: string; items: (AnimeCard & { votes: number; voted: boolean })[] };
/** Сезон: тайтлы, которые зрители ждут больше всего (голоса «Буду смотреть»). */
export function SeasonBlock() {
  const r = useLoad(() => api.get<SeasonResp>('/api/season'), []);
  const items = (r.data?.items || []).slice(0, 12);
  if (r.data && !items.length) return null;
  return (
    <section className="sec">
      <SecHead icon={<I.chart size={16} />} tone="green" title={r.data ? `Сезон: ${r.data.label.toLowerCase()}` : 'Сезон'} to="/season" side={<span className="sec-note">Ждут больше всего</span>} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Sk /> : null}
      <div className="hscroll" role="list">
        {items.map((a, i) => (
          <div role="listitem" key={a.id} className="hscroll-item">
            <PCard to={'/anime/' + a.url} poster={a.poster} title={a.title}
              badgeL={<span className={'chip badge-l rank-badge' + (i < 3 ? ' gold' : '')}>#{i + 1}</span>}
              badge={a.votes ? <><I.users size={12} />{a.votes}</> : null}
              meta={a.voted ? 'Ты ждёшь' : [a.kind, a.year].filter(Boolean).join(' · ')} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Персонаж недели: тройка лидеров и ссылка на голосование. */
export function CharWeekBlock() {
  const r = useLoad(() => api.get<CharWeekPage>('/api/charweek'), []);
  const p = r.data;
  return (
    <section className="sec">
      <SecHead icon={<I.medal size={16} />} tone="amber" title="Персонаж недели" to="/charweek" side={p ? <span className="sec-note">{p.total} {plural(p.total, 'голос', 'голоса', 'голосов')}</span> : null} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!p && !r.error ? <Skeleton h={120} r={16} /> : null}
      {p ? (
        p.top.length ? (
          <div className="hcw">
            {p.top.slice(0, 5).map((c, i) => (
              <Link key={c.anime.id + ':' + c.charId} to={'/anime/' + c.anime.url} className={'hcw-item' + (i === 0 ? ' first' : '')}>
                <span className="hcw-rank">{i === 0 ? <FI.crown size={15} /> : i + 1}</span>
                <img src={c.image} alt="" loading="lazy" />
                <span className="col" style={{ gap: 2, minWidth: 0 }}><b className="ellipsis">{c.name}</b><span className="faint ellipsis">{c.anime.title}</span></span>
                <b className="hcw-votes">{c.votes}</b>
              </Link>
            ))}
          </div>
        ) : <Link to="/charweek" className="card hcw-empty"><FI.crown size={20} /><span>Голосов пока нет — <b>выбери героя недели первым</b></span><I.right size={15} /></Link>
      ) : null}
    </section>
  );
}

/** Мои челленджи: прогресс недели и месяца. */
export function ChallengesBlock() {
  const r = useLoad(() => api.get<{ items: ChallengeProgress[] }>('/api/challenges'), []);
  return (
    <section className="sec">
      <SecHead icon={<I.target size={16} />} tone="green" title="Мои челленджи" to="/challenges" />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Skeleton h={110} r={16} /> : null}
      {r.data ? (
        <div className="hch">
          {r.data.items.map((c) => (
            <Link key={c.key} to="/challenges" className={'hch-item' + (c.done ? ' done' : '')}>
              <span className="hch-ico" aria-hidden="true">{c.done ? <I.check size={18} /> : <ChallengeIcon k={c.key} size={20} />}</span>
              <span className="col grow" style={{ gap: 4, minWidth: 0 }}>
                <span className="row" style={{ justifyContent: 'space-between', gap: 6 }}><b className="ellipsis">{c.title}</b><span className="faint">{Math.min(c.value, c.goal)}/{c.goal}</span></span>
                <span className="hch-bar"><i style={{ width: Math.min(100, (c.value / c.goal) * 100) + '%' }} /></span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}
