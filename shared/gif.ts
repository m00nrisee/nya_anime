// GIF в тексте сообщений: метка [gif:<путь на media.tenor.com>:<ширина>x<высота>].
// В базе хранится только путь — адрес собирается здесь, поэтому чужие ссылки в картинки не превращаются.

export const GIF_HOST = 'https://media.tenor.com/';
const PATH = '[A-Za-z0-9_-]{6,48}/[A-Za-z0-9_.-]{1,100}\\.gif';
export const GIF_RE = new RegExp(`\\[gif:(${PATH}):(\\d{1,4})x(\\d{1,4})\\]`, 'g');
export const GIF_MAX = 2;

export interface GifItem { token: string; preview: string; w: number; h: number; title: string }
export type BodyPart = { text: string } | { gif: { src: string; w: number; h: number } };

export const gifToken = (path: string, w: number, h: number) => `[gif:${path}:${Math.round(w)}x${Math.round(h)}]`;

/** Текст сообщения → куски текста и GIF. Неверные метки остаются обычным текстом. */
export function splitBody(text: string): BodyPart[] {
  const out: BodyPart[] = [];
  let last = 0;
  for (const m of text.matchAll(GIF_RE)) {
    const before = text.slice(last, m.index).replace(/^\n|\n$/g, '');
    if (before) out.push({ text: before });
    const w = Math.min(Number(m[2]) || 220, 498), h = Math.min(Number(m[3]) || 160, 498);
    out.push({ gif: { src: GIF_HOST + m[1], w, h } });
    last = m.index! + m[0].length;
  }
  const rest = text.slice(last).replace(/^\n/, '');
  if (rest) out.push({ text: rest });
  return out.length ? out : [{ text }];
}

/** Для превью и уведомлений: GIF показываем словом. */
export const gifLabel = (text: string) => text.replace(GIF_RE, 'GIF');
export const gifCount = (text: string) => [...text.matchAll(GIF_RE)].length;
