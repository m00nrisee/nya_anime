// GIF в тексте сообщений: метка [gif:<id GIPHY>:<ширина>x<высота>].
// В базе хранится только id — адрес картинки собирается здесь, поэтому чужие ссылки в картинки не превращаются.

export const GIF_MEDIA = 'https://media.giphy.com/media/';
export const GIF_ID = /^[A-Za-z0-9]{5,40}$/;
export const GIF_RE = /\[gif:([A-Za-z0-9]{5,40}):(\d{1,4})x(\d{1,4})\]/g;
export const GIF_MAX = 2;

export interface GifItem { token: string; preview: string; w: number; h: number; title: string }
export type BodyPart = { text: string } | { gif: { src: string; w: number; h: number } };

export const gifToken = (id: string, w: number, h: number) => `[gif:${id}:${Math.round(w)}x${Math.round(h)}]`;
/** 200.gif — высота 200 px (для сообщений), 100.gif — маленькое превью для панели. */
export const gifSrc = (id: string, small = false) => GIF_MEDIA + id + (small ? '/100.gif' : '/200.gif');

/** Текст сообщения → куски текста и GIF. Неверные метки остаются обычным текстом. */
export function splitBody(text: string): BodyPart[] {
  const out: BodyPart[] = [];
  let last = 0;
  for (const m of text.matchAll(GIF_RE)) {
    const before = text.slice(last, m.index).replace(/^\n|\n$/g, '');
    if (before) out.push({ text: before });
    const w = Math.min(Number(m[2]) || 220, 498), h = Math.min(Number(m[3]) || 200, 498);
    out.push({ gif: { src: gifSrc(m[1]), w, h } });
    last = m.index! + m[0].length;
  }
  const rest = text.slice(last).replace(/^\n/, '');
  if (rest) out.push({ text: rest });
  return out.length ? out : [{ text }];
}

/** Для превью и уведомлений: GIF показываем словом. */
export const gifLabel = (text: string) => text.replace(GIF_RE, 'GIF');
export const gifCount = (text: string) => [...text.matchAll(GIF_RE)].length;
