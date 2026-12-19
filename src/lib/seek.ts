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
