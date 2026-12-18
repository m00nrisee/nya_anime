import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { AnimeFull, Entry } from '../../shared/types';
import { yummyLink } from '../../shared/types';
import type { PlaybackStatus } from '../../shared/playback';
import { playbackResumePoint, updatePlaybackCheckpoint, type PlaybackCheckpoint, type PlayedRange } from '../../shared/playbackProgress';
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
  const player = useRef<HTMLVideoElement | null>(null);
  const saved = useRef(new Map<string, PlaybackCheckpoint>());
  const activeFile = useRef<string | null>(null);
  const [checkpoint, setCheckpoint] = useState<PlaybackCheckpoint | null>(null);
  const key = file ? testFileKey(selected, file) : null;
  const page = episodeWindow(count, pageAnchor);
  const episodes = page.start ? Array.from({ length: page.end - page.start + 1 }, (_, i) => page.start + i) : [];
  useEffect(() => {
    if (!file) { setLocalUrl(null); return; }
    const url = URL.createObjectURL(file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function closeFile() {
    if (player.current) capture(player.current);
    activeFile.current = null;
    setFile(null);
    setLocalUrl(null);
    setMediaError(false);
    setCheckpoint(null);
  }
  function openFile(f: File) {
    const id = testFileKey(selected, f);
    activeFile.current = id;
    setMediaError(false);
    setFile(f);
    setCheckpoint(saved.current.get(id) ?? null);
  }
  function capture(video: HTMLVideoElement, ended = false) {
    if (!key || key !== activeFile.current) return;
    const played: PlayedRange[] = [];
    for (let i = 0; i < video.played.length; i++) played.push([video.played.start(i), video.played.end(i)]);
    const next = updatePlaybackCheckpoint(saved.current.get(key) ?? null, { position: video.currentTime, duration: video.duration, played, ended });
    if (next) { saved.current.set(key, next); setCheckpoint(next); }
  }
  function restore(video: HTMLVideoElement) {
    if (!key || key !== activeFile.current) return;
    const position = playbackResumePoint(saved.current.get(key) ?? null, video.duration);
    if (position > 0) video.currentTime = position;
    capture(video);
  }
  function choose(ep: number) {
    if (!Number.isInteger(ep) || ep < 1 || ep > count || ep === selected) return;
    closeFile();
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
              {localUrl && file ? <video ref={player} key={localUrl} src={localUrl} controls playsInline preload="metadata" onLoadedMetadata={e => restore(e.currentTarget)} onTimeUpdate={e => capture(e.currentTarget)} onPause={e => capture(e.currentTarget)} onSeeked={e => capture(e.currentTarget)} onEnded={e => capture(e.currentTarget, true)} onError={() => setMediaError(true)} /> :
                <div className="watch-preview-empty">
                  <div className="watch-preview-play"><I.play /></div>
                  <h2 className="h3">Видеоплеер</h2>
                  <p className="muted">{statusError ? 'Не удалось проверить состояние сервера.' : status?.state === 'disabled' ? 'Источник видео пока не подключён.' : 'Для предпросмотра выбери свой видеофайл.'}</p>
                  <label className="btn primary watch-preview-file">
                    Выбрать видеофайл
                    <input type="file" accept="video/*,.mp4,.webm,.ogg,.mov" onChange={e => { const f = e.target.files?.[0]; if (f) openFile(f); }} />
                  </label>
                  <p className="watch-preview-note">Файл открывается только в браузере. Он не загружается на сервер.</p>
                </div>}
            </div>
            {mediaError ? <span className="err" role="alert">Браузер не смог воспроизвести файл. Попробуй MP4 или WebM.</span> : null}
            {file ? <div className="watch-preview-filebar"><span className="muted clamp2">{file.name}</span><button className="btn ghost sm" onClick={closeFile}>Закрыть файл</button></div> : null}
            {file && checkpoint ? <div className="watch-checkpoint">
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontWeight: 600 }}>{checkpoint.complete ? 'Локальный тест: видео просмотрено' : 'Локальный прогресс'}</span>
                <span className="muted">{formatPosition(checkpoint.position)} / {formatPosition(checkpoint.duration)}</span>
              </div>
              <progress max={100} value={Math.min(100, checkpoint.covered / checkpoint.duration * 100)} aria-label="Доля реально проигранного видео" />
              <div className="watch-preview-note">Просмотрено {Math.min(100, Math.floor(checkpoint.covered / checkpoint.duration * 100))}% видео. Перемотка не засчитывается. При повторном открытии этого файла в текущей странице позиция восстановится.</div>
            </div> : null}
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

/** Сопоставление только внутри текущей страницы, не сохраняем метаданные файла на сервере или в localStorage. */
function testFileKey(episode: number | null, file: File): string {
  return JSON.stringify([episode, file.name, file.size, file.lastModified, file.type]);
}
function formatPosition(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
