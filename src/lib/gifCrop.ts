// Анимированная аватарка и баннер: обычная обрезка рисует картинку на canvas и сохраняет WebP/JPEG,
// поэтому от GIF остаётся первый кадр. Здесь GIF обрезается покадрово и собирается обратно в GIF.
// Сначала — обрезка без пересжатия (gifLossless.ts): быстро и в исходном качестве. Пересборка с новой
// палитрой — только запасной путь, если вырезанный кусок не влезает в лимит.
// Разбор — gifuct-js, сборка и подбор палитры — gifenc (обе библиотеки MIT).
import { decompressFrames, parseGIF, type ParsedFrameWithoutPatch } from 'gifuct-js';
import { cropGifLossless } from './gifLossless';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';

/** Где лежит картинка на итоговом кадре: доли ширины и высоты результата. */
export interface CropRect { x: number; y: number; w: number; h: number }
/**
 * Попытка сжатия: ширина, высота, каждый какой кадр оставлять, сколько цветов в кадре и допуск:
 * насколько (по сумме каналов RGB) пиксель может отличаться от уже показанного, чтобы не перерисовывать его.
 */
export type GifAttempt = [w: number, h: number, step: number, colors: number, tolerance: number];

/** Попытки по убыванию качества. Видео, сохранённое в GIF, весит много: каждый кадр меняет почти все пиксели. */
export const GIF_ATTEMPTS: Record<'avatar' | 'banner', GifAttempt[]> = {
  avatar: [[320, 320, 1, 256, 0], [320, 320, 1, 256, 18], [256, 256, 1, 256, 24], [256, 256, 2, 128, 30], [220, 220, 2, 96, 36], [180, 180, 3, 64, 42], [150, 150, 4, 48, 48]],
  banner: [[960, 320, 1, 256, 0], [960, 320, 1, 256, 18], [780, 260, 1, 256, 24], [720, 240, 2, 128, 30], [600, 200, 2, 96, 36], [480, 160, 3, 64, 42], [420, 140, 4, 48, 48]],
};

const MAX_FRAMES = 400;
const MAX_PIXELS = 80e6; // кадры × площадь: защита от огромных GIF, которые повесят вкладку
const MAX_OUT_FRAMES = 150; // длинную анимацию прореживаем сразу, а не после нескольких неудачных попыток

/** Кадры анимации или null, если GIF неподвижный или не разбирается. */
export interface GifSource { width: number; height: number; gct: number[][] | null; frames: ParsedFrameWithoutPatch[] }
export async function gifFrames(file: Blob): Promise<GifSource | null> {
  try {
    const gif = parseGIF(await file.arrayBuffer());
    const frames = decompressFrames(gif, false);
    if (frames.length < 2) return null;
    return { width: gif.lsd.width, height: gif.lsd.height, gct: gif.gct ?? null, frames };
  } catch {
    return null;
  }
}

/** RGBA одного кадра из номеров цветов; прозрачные пиксели — нулевая альфа. */
function patchOf(f: ParsedFrameWithoutPatch) {
  const n = f.pixels.length, out = new Uint8ClampedArray(n * 4), t = f.transparentIndex;
  for (let i = 0; i < n; i++) {
    const k = f.pixels[i];
    if (k === t) continue;
    const c = f.colorTable[k] ?? [0, 0, 0], q = i * 4;
    out[q] = c[0]; out[q + 1] = c[1]; out[q + 2] = c[2]; out[q + 3] = 255;
  }
  return out;
}

/** Пределы сторон, которые принимает сервер. */
export const GIF_MAX_SIDE: Record<'avatar' | 'banner', [number, number]> = { avatar: [1024, 1024], banner: [2400, 1000] };

/**
 * Обрезать анимацию для аватарки или баннера. rect — положение картинки в долях итогового кадра.
 * Сначала обрезка без пересжатия; если кусок слишком большой — пересборка по ступеням attempts.
 */
export async function cropAnimation(src: GifSource, rect: CropRect, kind: 'avatar' | 'banner', maxBytes: number, onSlow?: () => void): Promise<Blob> {
  const box = { x: (-rect.x / rect.w) * src.width, y: (-rect.y / rect.h) * src.height, w: src.width / rect.w, h: src.height / rect.h };
  const [mw, mh] = GIF_MAX_SIDE[kind];
  if (Math.round(box.w) <= mw && Math.round(box.h) <= mh) {
    const bytes = cropGifLossless(src, box);
    if (bytes.length <= maxBytes) return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/gif' });
  }
  onSlow?.();
  await tick();
  return cropGif(src, rect, GIF_ATTEMPTS[kind], maxBytes);
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tick = () => new Promise((r) => setTimeout(r));
const depth = (n: number) => Math.max(2, Math.ceil(Math.log2(n)));

/** Обрезать анимацию; первая попытка, что уложилась в maxBytes, — результат. */
export async function cropGif(src: GifSource, rect: CropRect, attempts: GifAttempt[], maxBytes: number, background = '#17141f'): Promise<Blob> {
  const { width: W, height: H, frames } = src;
  if (frames.length > MAX_FRAMES || W * H * frames.length > MAX_PIXELS) throw new Error('GIF слишком длинный или большой — выбери покороче');
  const full = canvas(W, H), fctx = full.getContext('2d', { willReadFrequently: true })!;
  const patch = canvas(1, 1), pctx = patch.getContext('2d')!;
  const minStep = Math.ceil(frames.length / MAX_OUT_FRAMES);
  // Не растягивать больше исходника: увеличенная копия весит больше и выглядит не лучше, чем растянутая браузером
  const fit = Math.min(1, W / rect.w / attempts[0][0], H / rect.h / attempts[0][1]);
  for (const [aw, ah, wantStep, colors, tol] of attempts) {
    const ow = Math.max(16, Math.round(aw * fit)), oh = Math.max(16, Math.round(ah * fit));
    const step = Math.max(wantStep, minStep);
    const out = canvas(ow, oh), octx = out.getContext('2d', { willReadFrequently: true })!;
    octx.imageSmoothingQuality = 'high';
    const enc = GIFEncoder();
    const shown = new Uint8ClampedArray(ow * oh * 4); // что зритель видит после предыдущих кадров
    const changed = new Uint8Array(ow * oh);
    let first = true, wait = 0, tooBig = false;
    fctx.clearRect(0, 0, W, H);
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i], d = f.dims;
      const saved = f.disposalType === 3 ? fctx.getImageData(0, 0, W, H) : null;
      // Кадр GIF может быть заплаткой поверх предыдущего, с прозрачными пикселями
      if (patch.width !== d.width || patch.height !== d.height) { patch.width = d.width; patch.height = d.height; }
      pctx.putImageData(new ImageData(patchOf(f), d.width, d.height), 0, 0);
      fctx.drawImage(patch, d.left, d.top);
      wait += f.delay || 100;
      if ((i + 1) % step === 0 || i === frames.length - 1) {
        octx.fillStyle = background;
        octx.fillRect(0, 0, ow, oh);
        octx.drawImage(full, rect.x * ow, rect.y * oh, rect.w * ow, rect.h * oh);
        const rgba = octx.getImageData(0, 0, ow, oh).data;
        // Пиксели, почти не изменившиеся с прошлого кадра, делаем прозрачными: под ними остаётся старая картинка,
        // а длинные одинаковые участки GIF сжимает во много раз лучше шума.
        let n = 0;
        for (let p = 0, q = 0; p < changed.length; p++, q += 4) {
          const diff = first ? 1e9 : Math.abs(rgba[q] - shown[q]) + Math.abs(rgba[q + 1] - shown[q + 1]) + Math.abs(rgba[q + 2] - shown[q + 2]);
          changed[p] = diff > tol ? 1 : 0;
          n += changed[p];
        }
        const delay = Math.max(20, wait);
        wait = 0;
        if (n === 0) { // ничего не изменилось: крошечный прозрачный кадр держит паузу
          enc.writeFrame(new Uint8Array(ow * oh), ow, oh, { palette: [[0, 0, 0], [0, 0, 0]], delay, transparent: true, transparentIndex: 0, dispose: 1, colorDepth: 2 });
        } else {
          const pick = new Uint8ClampedArray(n * 4);
          for (let p = 0, k = 0; p < changed.length; p++) if (changed[p]) { pick.set(rgba.subarray(p * 4, p * 4 + 4), k); k += 4; }
          const palette = quantize(pick, first ? colors : colors - 1);
          const index = applyPalette(rgba, palette);
          const clear = palette.length; // свободный номер цвета — прозрачный
          for (let p = 0; p < changed.length; p++) {
            if (!changed[p]) { index[p] = clear; continue; }
            const c = palette[index[p]], q = p * 4;
            shown[q] = c[0]; shown[q + 1] = c[1]; shown[q + 2] = c[2];
          }
          if (!first) palette.push([0, 0, 0]);
          enc.writeFrame(index, ow, oh, first
            ? { palette, delay, colorDepth: depth(palette.length) }
            : { palette, delay, transparent: true, transparentIndex: clear, dispose: 1, colorDepth: depth(palette.length) });
        }
        first = false;
        if (enc.bytesView().length > maxBytes) { tooBig = true; break; } // эта попытка уже не уложится
      }
      if (f.disposalType === 2) fctx.clearRect(d.left, d.top, d.width, d.height);
      else if (saved) fctx.putImageData(saved, 0, 0);
      if (i % 6 === 5) await tick(); // не замораживать страницу на длинных анимациях
    }
    if (tooBig) continue;
    enc.finish();
    const bytes = enc.bytes();
    if (bytes.length <= maxBytes) return new Blob([bytes], { type: 'image/gif' });
  }
  throw new Error('Анимация получается слишком тяжёлой — выбери GIF покороче или поменьше');
}
