import { useEffect, useState } from 'react';
// Переход к моменту серии в плеере на странице тайтла.
// Контракт с плеером (интерфейс плеера ведёт ChatGPT):
//  1) адрес страницы получает ?ep=<серия>&t=<секунды> и якорь #t-watch;
//  2) на window отправляется событие 'nya:seek' с detail { episode, t } — плеер на этой же странице
//     может переключить серию и перемотать без перезагрузки.
export type SeekDetail = { episode: number; t: number };

export function seekHref(animeUrl: string, episode: number, t: number) {
  return `/anime/${animeUrl}?ep=${episode}&t=${Math.max(0, Math.floor(t))}#t-watch`;
}

export function seekTo(episode: number, t: number) {
  const u = new URL(location.href);
  u.searchParams.set('ep', String(episode));
  u.searchParams.set('t', String(Math.max(0, Math.floor(t))));
  u.hash = 't-watch';
  history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  window.dispatchEvent(new CustomEvent<SeekDetail>('nya:seek', { detail: { episode, t: Math.max(0, Math.floor(t)) } }));
  document.getElementById('t-watch')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Последнее время плеера на странице (плеер шлёт 'nya:player-time' примерно раз в 5 с). */
export function usePlayerTime(): SeekDetail | null {
  const [v, setV] = useState<SeekDetail | null>(null);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<SeekDetail>).detail; if (d && Number.isFinite(d.t) && Number.isFinite(d.episode)) setV({ episode: d.episode, t: Math.floor(d.t) }); };
    window.addEventListener('nya:player-time', on);
    return () => window.removeEventListener('nya:player-time', on);
  }, []);
  return v;
}
