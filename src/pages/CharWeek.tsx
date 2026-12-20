// Персонаж недели: голосование за героев онгоингов, лидеры и архив победителей.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnimeCard } from '../../shared/types';
import type { CharWeekPage } from '../../shared/fun';
import { CharPicker } from '../components/FunTitle';
import { PageHead } from '../components/layout';
import { ErrorBox, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { plural } from '../lib/format';
import '../components/fun.css';
import { FI } from '../components/funIcons';

const left = (t: number) => {
  const s = Math.max(0, t - Date.now() / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  return d ? `${d} ${plural(d, 'день', 'дня', 'дней')} ${h} ч` : `${h} ч`;
};

export default function CharWeek() {
  const { user } = useAuth();
  const toast = useToast();
  const r = useLoad(() => api.get<CharWeekPage>('/api/charweek'), [user?.id]);
  const ongoing = useLoad(() => api.get<{ items: AnimeCard[] }>('/api/anime/catalog?status=ongoing&limit=24'), []);
  const [anime, setAnime] = useState<AnimeCard | null>(null);
  const p = r.data;
  const vote = async (charId: number | null) => {
    if (!anime || !charId) { setAnime(null); return; }
    try { await api.post('/api/charweek/vote', { animeId: anime.id, charId }); setAnime(null); r.reload(); toast('Голос принят — можно поменять до конца недели'); } catch (e: any) { toast(e.message); }
  };
  const max = Math.max(1, ...(p?.top.map((x) => x.votes) ?? []));
  return (
    <main className="wrap col" style={{ gap: 20, paddingBottom: 64 }}>
      <PageHead title="Персонаж недели" count={p ? `${p.total} ${plural(p.total, 'голос', 'голоса', 'голосов')} · итоги через ${left(p.endsAt)}` : undefined} />
      <p className="muted" style={{ margin: 0, maxWidth: 660 }}>Каждую неделю выбираем героя среди тайтлов, которые выходят сейчас. Один голос на неделю — его можно перенести до понедельника.</p>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!p && !r.error ? <Skeleton h={240} r={16} /> : null}
      {p ? (
        <section className="card fun-panel">
          <span className="faint fun-kicker">Лидеры недели</span>
          {!p.top.length ? <p className="muted" style={{ margin: 0 }}>Голосов пока нет — твой может стать первым.</p> : (
            <ol className="cw-top">
              {p.top.map((c, i) => (
                <li key={c.anime.id + ':' + c.charId} className={p.mine?.charId === c.charId && p.mine.animeId === c.anime.id ? 'mine' : ''}>
                  <span className="cw-n">{i === 0 ? <FI.crown size={18} /> : i + 1}</span>
                  <img src={c.image} alt="" loading="lazy" />
                  <div className="col grow" style={{ minWidth: 0, gap: 4 }}>
                    <b className="ellipsis">{c.name}</b>
                    <Link to={'/anime/' + c.anime.url} className="faint ellipsis" style={{ fontSize: 13 }}>{c.anime.title}</Link>
                    <div className="cw-bar"><i style={{ width: (c.votes / max) * 100 + '%' }} /></div>
                  </div>
                  <b className="cw-votes">{c.votes}</b>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}
      {user ? (
        <section className="col" style={{ gap: 12 }}>
          <h2 className="h3" style={{ margin: 0 }}>{p?.mine ? 'Переголосовать' : 'Проголосовать'}: выбери онгоинг</h2>
          {!ongoing.data ? <Skeleton h={160} r={14} /> : (
            <div className="cw-titles">
              {ongoing.data.items.map((a) => (
                <button key={a.id} className={'cw-title' + (p?.mine?.animeId === a.id ? ' on' : '')} onClick={() => setAnime(a)}>
                  <Poster src={a.poster} alt="" />
                  <span>{a.title}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : <p className="muted"><Link to="/login?next=/charweek">Войди</Link>, чтобы проголосовать.</p>}
      {p?.winners.length ? (
        <section className="col" style={{ gap: 12 }}>
          <h2 className="h3" style={{ margin: 0 }}>Победители прошлых недель</h2>
          <div className="fav-gallery">
            {p.winners.map((c) => (
              <Link key={c.week} to={'/anime/' + c.anime.url} className="fav-g">
                <img src={c.image} alt="" loading="lazy" />
                <b className="ellipsis">{c.name}</b>
                <span className="faint ellipsis">{c.anime.title} · {c.votes}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      {anime ? <CharPicker animeId={anime.id} mine={p?.mine?.animeId === anime.id ? p.mine.charId : null} onClose={() => setAnime(null)} onPick={vote} title={'Герой недели из «' + anime.title + '»'} /> : null}
    </main>
  );
}
