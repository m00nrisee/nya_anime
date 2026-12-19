import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from './ui';
import { isExtra } from '../lib/filters';
import { usePrefs } from '../lib/prefs';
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
  const toast = useToast();
  const prefs = usePrefs();
  const [off, setOff] = useState<Set<number>>(new Set());
  const choices = (rec.data?.items ?? []).filter((i) => !off.has(i.anime.id) && !(prefs.hideExtras && isExtra(i.anime.kind)));
  const notForMe = async (a: { id: number; title: string; poster: string | null }) => {
    setOff((s) => new Set(s).add(a.id));
    try {
      await api.post('/api/rec-feedback', { animeId: a.id, title: a.title, poster: a.poster });
      toast({ text: `«${a.title}» больше не будет в рекомендациях`, action: { label: 'Вернуть', run: () => { setOff((s) => { const n = new Set(s); n.delete(a.id); return n; }); void api.del(`/api/rec-feedback/${a.id}/0`).catch(() => {}); } } });
    } catch (e: any) { setOff((s) => { const n = new Set(s); n.delete(a.id); return n; }); toast(e.message); }
  };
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
              badge={anime.rating ? <span className="x-rating row" style={{ gap: 4 }}><I.star size={12} style={{ color: 'var(--yellow)' }} />{anime.rating.toFixed(1)}</span> : null}
              badgeL={signal ? <span className="chip white badge-l">{signal}</span> : null}
              meta={reason}
              onHide={() => notForMe(anime)}
              hideLabel="Не рекомендовать"
            />
          );
        })}
      </div>
    </section>
  );
}
