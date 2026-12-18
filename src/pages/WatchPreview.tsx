import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { AnimeFull, Entry } from '../../shared/types';
import { yummyLink } from '../../shared/types';
import type { PlaybackStatus } from '../../shared/playback';
import { Ambient, ErrorBox, I, Poster, Skeleton, useLoad } from '../components/ui';
import { api } from '../lib/api';
import { airedEpisodes, chooseEpisode, episodeWindow, type WatchProgress } from '../lib/watchPreview';
import './watchPreview.css';

type AnimeResponse = { anime: AnimeFull; entry: Entry | null; progress?: WatchProgress[] };

export default function WatchPreview() {
  const { id } = useParams();
  const [query] = useSearchParams();
  const r = useLoad(() => api.get<AnimeResponse>('/api/anime/' + encodeURIComponent(id!)), [id]);
  const status = useLoad(() => api.get<PlaybackStatus>('/api/playback/status'), []);
  if (r.error) return <main className="wrap"><ErrorBox text={r.error} retry={r.reload} /></main>;
  if (!r.data || (r.loading && r.data.anime.url !== id && String(r.data.anime.id) !== id))
    return <main className="wrap" style={{ paddingTop: 32 }}><Skeleton h={420} r={20} /></main>;
  return <Preview key={r.data.anime.id + ':' + (query.get('episode') ?? '')} data={r.data} requested={query.get('episode')} status={status.data} statusError={status.error} />;
}

function Preview({ data, requested, status, statusError }: { data: AnimeResponse; requested: string | null; status: PlaybackStatus | null; statusError: string | null }) {
  const { anime, entry } = data;
  const count = airedEpisodes(anime);
  const watched = Math.min(count, Math.max(0, entry?.episode ?? 0));
  const [selected, setSelected] = useState(() => chooseEpisode(count, watched, data.progress ?? [], requested));
  const [pageAnchor, setPageAnchor] = useState<number | null>(selected);
  const [file, setFile] = useState<File | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const page = episodeWindow(count, pageAnchor);
  const episodes = page.start ? Array.from({ length: page.end - page.start + 1 }, (_, i) => page.start + i) : [];
  useEffect(() => {
    if (!file) { setLocalUrl(null); return; }
    const url = URL.createObjectURL(file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function choose(ep: number) {
    if (!Number.isInteger(ep) || ep < 1 || ep > count || ep === selected) return;
    setFile(null);
    setLocalUrl(null);
    setMediaError(false);
    setSelected(ep);
    setPageAnchor(ep);
  }
  return (
    <div className="page">
      <Ambient src={anime.posterFull || anime.poster} />
      <main className="wrap watch-preview">
        <Link className="link" to={'/anime/' + anime.url}>← К странице аниме</Link>
        <div className="watch-preview-heading">
          <Poster src={anime.poster} alt="" style={{ width: 62, borderRadius: 10, flexShrink: 0 }} />
          <div className="grow col" style={{ gap: 6, minWidth: 0 }}>
            <h1 className="h2">{anime.title}</h1>
            <span className="muted">{[anime.kind, anime.year, selected ? `Серия ${selected}` : null].filter(Boolean).join(' · ')}</span>
          </div>
          <span className="watch-preview-label">Локальный тест</span>
        </div>
        <div className="watch-preview-grid">
          <section className="card watch-preview-main">
            <div className="watch-preview-screen">
              {localUrl && file ? <video key={localUrl} src={localUrl} controls playsInline preload="metadata" onError={() => setMediaError(true)} /> :
                <div className="watch-preview-empty">
                  <div className="watch-preview-play"><I.play /></div>
                  <h2 className="h3">Видеоплеер</h2>
                  <p className="muted">{statusError ? 'Не удалось проверить состояние сервера.' : status?.state === 'disabled' ? 'Источник видео пока не подключён.' : 'Для предпросмотра выбери свой видеофайл.'}</p>
                  <label className="btn primary watch-preview-file">
                    Выбрать видеофайл
                    <input type="file" accept="video/*,.mp4,.webm,.ogg,.mov" onChange={e => { const f = e.target.files?.[0]; if (f) { setMediaError(false); setFile(f); } }} />
                  </label>
                  <p className="watch-preview-note">Файл открывается только в браузере. Он не загружается на сервер.</p>
                </div>}
            </div>
            {mediaError ? <span className="err" role="alert">Браузер не смог воспроизвести файл. Попробуй MP4 или WebM.</span> : null}
            {file ? <div className="watch-preview-filebar"><span className="muted clamp2">{file.name}</span><button className="btn ghost sm" onClick={() => { setFile(null); setLocalUrl(null); setMediaError(false); }}>Закрыть файл</button></div> : null}
            <div className="watch-preview-toolbar">
              <button className="btn ghost" disabled={selected === null || selected <= 1} onClick={() => selected !== null && choose(selected - 1)}>← Предыдущая</button>
              <span className="muted">{selected === null ? 'Серии ещё не вышли' : `Серия ${selected} из ${count}`}</span>
              <button className="btn ghost" disabled={selected === null || selected >= count} onClick={() => selected !== null && choose(selected + 1)}>Следующая →</button>
            </div>
            <div className="watch-preview-note">Озвучки появятся после подключения официального источника. Локальный тест не изменяет историю просмотра.</div>
          </section>
          <aside className="card watch-preview-episodes">
            <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <h2 className="h3">Серии</h2>
              <span className="muted" style={{ fontSize: 13 }}>{watched} / {count}</span>
            </div>
            {count ? <>
              <div className="watch-preview-episode-grid">{episodes.map(ep => <button key={ep} className={`watch-episode${ep === selected ? ' selected' : ''}${ep <= watched ? ' finished' : ''}`} aria-pressed={ep === selected} aria-label={`Серия ${ep}${ep <= watched ? ', просмотрено' : ''}`} onClick={() => choose(ep)}>{ep}</button>)}</div>
              {count > 60 ? <div className="watch-preview-pagination">
                <button className="btn ghost sm" disabled={page.start <= 1} onClick={() => setPageAnchor(Math.max(1, page.start - 60))}>←</button>
                <span className="muted">{page.start}–{page.end}</span>
                <button className="btn ghost sm" disabled={page.end >= count} onClick={() => setPageAnchor(page.end + 1)}>→</button>
              </div> : null}
              <div className="watch-preview-note">Активная серия выделена цветом сайта, просмотренные — зелёным.</div>
            </> : <p className="muted">Нет вышедших серий.</p>}
            <a className="btn ghost" href={yummyLink(anime.url)} target="_blank" rel="noreferrer">Открыть карточку на Yummy Anime</a>
          </aside>
        </div>
      </main>
    </div>
  );
}
