// Рецензии и статьи фанатов по тайтлу: средняя оценка рецензий, список и кнопка «Написать».
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { NewsPost, ReviewsPage } from '../../shared/news';
import { NewsCard, NewsEditor } from '../pages/News';
import { ErrorBox, I, Skeleton, useLoad, useToast } from './ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { plural } from '../lib/format';
import './community.css';

export function TitleReviews({ anime }: { anime: { id: number; title: string; poster: string | null } }) {
  const { user } = useAuth();
  const toast = useToast();
  const [kind, setKind] = useState<'all' | 'review' | 'article'>('all');
  const [writing, setWriting] = useState<'review' | 'article' | null>(null);
  const r = useLoad(() => api.get<ReviewsPage>(`/api/anime/${anime.id}/reviews` + (kind === 'all' ? '' : '?kind=' + kind)), [anime.id, kind, user?.id]);
  const s = r.data?.summary;
  const update = (id: number, x: NewsPost | null) => r.setData((d) => d && { ...d, items: x ? d.items.map((y) => (y.id === id ? x : y)) : d.items.filter((y) => y.id !== id) });
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="sec-head">
        <h2>Рецензии и статьи</h2>
        <div className="side row" style={{ gap: 8 }}>
          {user ? (
            <>
              {r.data?.mine ? <Link className="btn ghost sm" to={'/news/' + r.data.mine}><I.star size={13} />Моя рецензия</Link> : <button className="btn primary sm" onClick={() => setWriting('review')}><I.star size={13} />Написать рецензию</button>}
              <button className="btn ghost sm" onClick={() => setWriting('article')}><I.pen size={13} />Статья</button>
            </>
          ) : <Link className="btn ghost sm" to="/login">Войти, чтобы написать</Link>}
        </div>
      </div>
      {s && (s.reviews || s.articles) ? (
        <div className="rv-summary">
          {s.avg ? <span className="rv-big">{s.avg.toFixed(1)}<small style={{ fontSize: 14, color: 'var(--muted)' }}>/10</small></span> : null}
          <span className="col" style={{ gap: 2 }}>
            <b>{s.avg ? 'Оценка по рецензиям фанатов' : 'Публикации фанатов'}</b>
            <span className="muted" style={{ fontSize: 13 }}>{s.reviews} {plural(s.reviews, 'рецензия', 'рецензии', 'рецензий')} · {s.articles} {plural(s.articles, 'статья', 'статьи', 'статей')}</span>
          </span>
          <div className="seg" role="tablist" aria-label="Что показать" style={{ marginLeft: 'auto' }}>
            {([['all', 'Всё'], ['review', 'Рецензии'], ['article', 'Статьи']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>{l}</button>)}
          </div>
        </div>
      ) : null}
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={140} r={16} /> : null}
      {r.data && !r.data.items.length ? (
        <div className="c2-empty"><I.star size={22} /><b>Рецензий пока нет</b><span>Поделись впечатлением — с оценкой и без спойлеров. Лучшие поднимаются наверх по отметкам.</span></div>
      ) : null}
      <div className="news-list">{r.data?.items.map((n) => <NewsCard key={n.id} n={n} onChange={(x) => update(n.id, x)} />)}</div>
      {writing ? <NewsEditor kind={writing} anime={anime} onClose={() => setWriting(null)} onSaved={() => { setWriting(null); r.reload(); toast({ text: writing === 'review' ? 'Рецензия опубликована' : 'Статья опубликована', kind: 'success' }); }} /> : null}
    </div>
  );
}
