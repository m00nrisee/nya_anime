import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { AnimeFull, Entry, KodikPlayer } from '../../shared/types';
import { Ambient, ErrorBox, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fullPoster } from '../lib/entry';

type Resp = { anime: AnimeFull; entry: Entry | null; archive: unknown };
type PlayerResp = { player: KodikPlayer };

export default function Watch() {
  const { id } = useParams();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const info = useLoad(() => api.get<Resp>('/api/anime/' + encodeURIComponent(id!)), [id]);
  const initialEpisode = Math.max(1, Number(search.get('episode') || info.data?.entry?.episode || 1) || 1);
  const [episode, setEpisode] = useState(initialEpisode);
  const [translation, setTranslation] = useState<string | null>(null);

  useEffect(() => {
    const n = Math.max(1, Number(search.get('episode') || info.data?.entry?.episode || 1) || 1);
    setEpisode(n);
  }, [id]);

  const player = useLoad(
    () => api.get<PlayerResp>(`/api/anime/${encodeURIComponent(id!)}/player?episode=${episode}`),
    [id, episode],
  );

  const a = info.data?.anime;
  const p = player.data?.player;
  const total = Math.max(a?.episodes?.count || 0, a?.episodes?.aired || 0, p?.totalEpisodes || 0);
  const isMovie = a?.kindAlias === 'movie' || total <= 1;
  const translations = p?.translations || [];
  const currentTranslation = useMemo(
    () => translations.find((x) => x.id === translation) || translations[0] || null,
    [translations, translation],
  );

  useEffect(() => {
    if (translations.length && !translations.some((x) => x.id === translation)) setTranslation(translations[0].id);
  }, [p?.url, translations.length]);

  useEffect(() => {
    if (a) document.title = `${a.title} · Серия ${isMovie ? '' : episode} — Nya Anime`;
    return () => { document.title = 'Nya Anime'; };
  }, [a?.title, episode, isMovie]);

  const changeEpisode = (n: number) => {
    if (!a) return;
    const next = Math.max(1, Math.min(total || 10000, n));
    setEpisode(next);
    setSearch((s) => {
      s.set('episode', String(next));
      return s;
    }, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const markWatched = async (n: number) => {
    if (!user || isMovie) return;
    try {
      const res = await api.put<{ entry: Entry }>(`/api/entries/${a!.id}`, { status: 'watching', episode: n });
      window.dispatchEvent(new CustomEvent('nya:entry', { detail: res.entry }));
      toast(`Отмечено: ${n}-я серия`);
    } catch (e: any) {
      toast(e.message);
    }
  };

  if (info.error) return <main className="wrap"><ErrorBox text={info.error} retry={info.reload} /></main>;
  if (!a) return <main className="wrap" style={{ paddingTop: 36 }}><Skeleton h={500} r={22} /></main>;

  const prev = episode > 1 ? episode - 1 : null;
  const next = total && episode < total ? episode + 1 : null;
  const iframeUrl = p?.url ? (() => {
    const u = new URL(p.url);
    if (currentTranslation) u.searchParams.set('translation', currentTranslation.id);
    return u.toString();
  })() : null;

  return (
    <div className="page">
      <Ambient src={a.posterFull || fullPoster(a.poster)} />
      <main className="wrap col watch-page">
        <div className="row watch-top">
          <div className="grow">
            <Link className="link" to={`/anime/${a.url}`}>← Вернуться к тайтлу</Link>
            <h1 className="h1 watch-title">{a.title}</h1>
            {!isMovie ? <div className="muted">Серия {episode}{total ? ` из ${total}` : ''}</div> : null}
          </div>
          {user && !isMovie ? <button className="btn ghost" onClick={() => markWatched(episode)}>Отметить серию просмотренной</button> : null}
        </div>

        <section className="watch-player card">
          {player.loading && !iframeUrl ? <div className="watch-loading"><Skeleton h={650} r={18} /></div> : null}
          {player.error ? (
            <div className="watch-error">
              <div className="h2">Не удалось загрузить плеер</div>
              <p className="muted">{player.error}</p>
              <button className="btn primary" onClick={player.reload}>Повторить</button>
            </div>
          ) : iframeUrl ? (
            <iframe
              key={iframeUrl}
              className="watch-iframe"
              src={iframeUrl}
              title={a.title}
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              allowFullScreen
              referrerPolicy="no-referrer"
            />
          ) : null}
        </section>

        {!isMovie ? (
          <section className="card watch-controls">
            <div className="row" style={{ justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn ghost" disabled={!prev} onClick={() => prev && changeEpisode(prev)}>← Предыдущая</button>
                <button className="btn primary" disabled={!next} onClick={() => next && changeEpisode(next)}>Следующая →</button>
              </div>
              {translations.length ? (
                <label className="watch-translation">
                  <span className="muted">Озвучка</span>
                  <select className="field" value={currentTranslation?.id || ''} onChange={(e) => setTranslation(e.target.value)}>
                    {translations.map((x) => <option key={x.id} value={x.id}>{x.title}{x.type === 'subtitles' ? ' · субтитры' : ''}</option>)}
                  </select>
                </label>
              ) : null}
            </div>
            <div className="episode-grid">
              {Array.from({ length: total || 0 }, (_, i) => i + 1).map((n) => (
                <button key={n} className={n === episode ? 'episode active' : 'episode'} onClick={() => changeEpisode(n)}>{n}</button>
              ))}
            </div>
          </section>
        ) : null}

        <section className="row watch-meta">
          <Poster src={a.poster} alt="" style={{ width: 64, borderRadius: 10, flexShrink: 0 }} />
          <div className="grow">
            <div style={{ fontWeight: 750 }}>{a.title}</div>
            <div className="muted" style={{ fontSize: 14 }}>{[a.year, a.kind, a.studios[0]].filter(Boolean).join(' · ')}</div>
          </div>
          <Link className="btn ghost" to={`/anime/${a.url}`}>О странице</Link>
        </section>
      </main>
    </div>
  );
}
