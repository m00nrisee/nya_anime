// Своя аватарка: браузер уменьшает и обрезает картинку до квадрата, сервер проверяет тип по
// сигнатуре файла и размеры по заголовку (защита от «картинок-бомб»), хранит в base64 в D1.
// Анимированные GIF браузер обрезает покадрово (src/lib/gifCrop.ts) — для них лимит размера свой.

export const AVATAR_MAX_BYTES = 300 * 1024;
export const AVATAR_MAX_SIDE = 1024;
export const AVATAR_PATH = '/api/avatars/';

export type AvatarMime = 'image/webp' | 'image/jpeg' | 'image/png' | 'image/gif';
export interface ImageInfo { mime: AvatarMime; width: number; height: number }

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

/** Тип и размеры картинки по заголовку; null — не WebP/JPEG/PNG/GIF или повреждённый файл. */
export function imageInfo(b: Uint8Array): ImageInfo | null {
  if (b.length < 24) return null;
  // GIF: сигнатура GIF87a/GIF89a, затем ширина и высота логического экрана
  if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return { mime: 'image/gif', width: u16le(b, 6), height: u16le(b, 8) };
  // PNG: сигнатура, затем чанк IHDR с шириной и высотой
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG' && ascii(b, 12, 4) === 'IHDR') {
    return { mime: 'image/png', width: u32be(b, 16), height: u32be(b, 20) };
  }
  // WebP: RIFF....WEBP и один из трёх форматов
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP' && b.length >= 30) {
    const kind = ascii(b, 12, 4);
    if (kind === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { mime: 'image/webp', width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    if (kind === 'VP8L' && b[20] === 0x2f) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { mime: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X') return { mime: 'image/webp', width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
    return null;
  }
  // JPEG: ищем маркер начала кадра SOFn
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = u16be(b, i + 2);
      if (len < 2) return null;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { mime: 'image/jpeg', width: u16be(b, i + 7), height: u16be(b, i + 5) };
      i += 2 + len;
    }
    return null;
  }
  return null;
}

export const BANNER_MAX_BYTES = 600 * 1024;
export const BANNER_MAX_W = 2400, BANNER_MAX_H = 1000;

/** Проверка загрузки: тип, размер файла и стороны. Текст ошибки — для пользователя. */
export function checkImage(b: Uint8Array, maxBytes: number, maxW: number, maxH: number, gifMaxBytes = 0): { ok: true; info: ImageInfo } | { ok: false; error: string } {
  if (!b.length) return { ok: false, error: 'Пустой файл' };
  const info = imageInfo(b);
  const gif = info?.mime === 'image/gif' && gifMaxBytes > 0;
  const limit = gif ? gifMaxBytes : maxBytes;
  if (b.length > limit) return { ok: false, error: `Картинка слишком большая: до ${Math.round(limit / 1024)} КБ после сжатия` };
  if (!info || (info.mime === 'image/gif' && !gif)) return { ok: false, error: gifMaxBytes ? 'Нужна картинка WebP, JPEG, PNG или GIF' : 'Нужна картинка WebP, JPEG или PNG' };
  if (!info.width || !info.height || info.width > maxW || info.height > maxH) return { ok: false, error: `Слишком большое разрешение: до ${maxW}×${maxH}` };
  return { ok: true, info };
}
/** Анимация весит больше: до 1,4 МБ (в base64 это меньше 2 МБ — предел строки D1). */
export const GIF_MAX_BYTES = 1400 * 1024;
export const checkAvatar = (b: Uint8Array) => checkImage(b, AVATAR_MAX_BYTES, AVATAR_MAX_SIDE, AVATAR_MAX_SIDE, GIF_MAX_BYTES);
export const checkBanner = (b: Uint8Array) => checkImage(b, BANNER_MAX_BYTES, BANNER_MAX_W, BANNER_MAX_H, GIF_MAX_BYTES);

export function toBase64(b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(s: string) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Адрес своей аватарки: только наш путь и ключ из 32 шестнадцатеричных символов. */
export const BANNER_PATH = '/api/banners/';
export const isOwnAvatar = (v: unknown): v is string => typeof v === 'string' && /^\/api\/avatars\/[0-9a-f]{32}$/.test(v);
