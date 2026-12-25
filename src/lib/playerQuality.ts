/** Адрес серии у источника заканчивается её лучшим качеством («/720p»). Неизвестный формат — null. */
export function bestQuality(url: string): 'HD' | 'SD' | null {
  const m = /\/(\d{3,4})p\/?$/.exec(URL.canParse(url) ? new URL(url).pathname : '');
  return m ? (Number(m[1]) >= 720 ? 'HD' : 'SD') : null;
}
