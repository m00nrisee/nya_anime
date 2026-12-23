// Общий топ сайта по популярности на Yummy Anime (просмотры), а не личный список владельца.
import { Link, useSearchParams } from 'react-router-dom';
import type { AnimeCard, Status } from '../../shared/types';
import { STATUS_LABEL } from '../../shared/types';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api, qs } from '../lib/api';
import { PageHead } from '../components/layout';
import { useAuth } from '../lib/auth';
import { compactNum } from '../lib/format';

type Item = AnimeCard & { mine: { status: Status; episode: number } | null };

const TABS = [
  { key: 'popular', label: 'Популярное', hint: 'Больше всего просмотров на Yummy Anime', q: { sort: 'popular' } },
  { key: 'best', label: 'Лучшее', hint: 'Рейтинг зрителей Yummy Anime', q: { sort: 'top' } },
  { key: 'ongoing', label: 'Онгоинги', hint: 'Выходят сейчас — самые смотрибельные', q: { sort: 'popular', status: 'ongoing' } },
  { key: 'movie', label: 'Фильмы', hint: 'Полнометражные', q: { sort: 'popular', types: 'movie' } },
  { key: 'new', label: 'Новинки года', hint: 'Самое популярное за этот год', q: { sort: 'popular', from_year: String(new Date().getFullYear()) } },
] as const;

export default function Top() {
  const { user } = useAuth();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const tab = TABS.find((t) => t.key === sp.get('tab')) || TABS[0];
  const r = useLoad(() => api.get<{ items: Item[] }>('/api/anime/catalog' + qs({ ...tab.q, limit: 100, offset: 0 })), [tab.key, user?.id]);
  const items = r.data?.items || [];

  const plan = async (t: Item) => {
    if (!user) return toast({ text: 'Войди, чтобы добавлять в планы', action: { label: 'Войти', run: () => (location.href = '/login?next=/top') } });
    try {
      await api.put('/api/entries/' + t.id, { status: 'planned' });
      r.setData((d) => d && { items: d.items.map((x) => (x.id === t.id ? { ...x, mine: { status: 'planned', episode: 0 } } : x)) });
      toast(`«${t.title}» в планах`);
    } catch (e: any) { toast(e.message); }
  };

  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <PageHead title="Топ аниме" count={r.data ? items.length : null} />
      <div className="col" style={{ gap: 16 }}>
        <div className="top-tabs" role="tablist" aria-label="Какой топ">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={t.key === tab.key} onClick={() => setSp(t.key === 'popular' ? {} : { tab: t.key }, { replace: true })}>
              <b>{t.label}</b><span>{t.hint}</span>
            </button>
          ))}
        </div>
        {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
        <ol className="top-list">
          {r.loading && !r.data ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} h={132} r={14} />) : null}
          {items.map((t, i) => (
            <li key={t.id} className={'top-row' + (i < 3 ? ' podium p' + (i + 1) : '')}>
              <span className="top-rank" aria-label={'Место ' + (i + 1)}>{i + 1}</span>
              <Link to={'/anime/' + t.url} className="pz top-poster" tabIndex={-1} aria-hidden="true"><Poster src={t.poster} alt="" /></Link>
              <div className="col" style={{ gap: 6, minWidth: 0 }}>
                <Link to={'/anime/' + t.url} className="top-title">{t.title}</Link>
                <span className="top-meta">{[t.kind, t.year, t.episodes?.count ? t.episodes.count + ' сер.' : null, t.status].filter(Boolean).join(' · ')}</span>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {t.genres.slice(0, 3).map((g) => <Link key={g} className="chip outline" to={'/catalog?genre=' + encodeURIComponent(g)}>{g}</Link>)}
                </div>
              </div>
              <div className="top-side">
                {t.rating ? <span className="top-score x-rating"><I.star size={13} />{t.rating.toFixed(1)}</span> : null}
                {t.views ? <span className="top-views" title="Просмотры на Yummy Anime"><I.eye size={13} />{compactNum(t.views)}</span> : null}
                {t.mine ? (
                  <span className="chip outline">{STATUS_LABEL[t.mine.status]}{t.mine.status === 'watching' ? ` · ${t.mine.episode}` : ''}</span>
                ) : (
                  <button className="btn ghost xs" onClick={() => plan(t)}><I.plus size={11} />В планы</button>
                )}
              </div>
            </li>
          ))}
        </ol>
        {r.data && !items.length ? <div className="empty">Ничего нет</div> : null}
      </div>
    </main>
  );
}
