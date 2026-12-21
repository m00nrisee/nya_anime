// Анимированная аватарка и баннер: обычная обрезка рисует картинку на canvas и сохраняет WebP/JPEG,
// поэтому от GIF остаётся первый кадр. Здесь GIF обрезается покадрово и собирается обратно в GIF.
// Разбор — gifuct-js, сборка и подбор палитры — gifenc (обе библиотеки MIT).
import { decompressFrames, parseGIF, type ParsedFrame } from 'gifuct-js';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';

/** Где лежит картинка на итоговом кадре: доли ширины и высоты результата. */
export interface CropRect { x: number; y: number; w: number; h: number }
/** Попытки по убыванию качества: ширина, высота, каждый какой кадр оставлять. */
export type GifAttempt = [w: number, h: number, step: number];

const MAX_FRAMES = 400;
const MAX_PIXELS = 80e6; // кадры × площадь: защита от огромных GIF, которые повесят вкладку

/** Кадры анимации или null, если GIF неподвижный или не разбирается. */
export async function gifFrames(file: Blob): Promise<{ width: number; height: number; frames: ParsedFrame[] } | null> {
  try {
    const gif = parseGIF(await file.arrayBuffer());
    const frames = decompressFrames(gif, true);
    if (frames.length < 2) return null;
    return { width: gif.lsd.width, height: gif.lsd.height, frames };
  } catch {
    return null;
  }
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tick = () => new Promise((r) => setTimeout(r));

/** Обрезать анимацию; первая попытка, что уложилась в maxBytes, — результат. */
export async function cropGif(src: { width: number; height: number; frames: ParsedFrame[] }, rect: CropRect, attempts: GifAttempt[], maxBytes: number, background = '#17141f'): Promise<Blob> {
  const { width: W, height: H, frames } = src;
  if (frames.length > MAX_FRAMES || W * H * frames.length > MAX_PIXELS) throw new Error('GIF слишком длинный или большой — выбери покороче');
  const full = canvas(W, H), fctx = full.getContext('2d', { willReadFrequently: true })!;
  const patch = canvas(1, 1), pctx = patch.getContext('2d')!;
  for (const [ow, oh, step] of attempts) {
    const out = canvas(ow, oh), octx = out.getContext('2d', { willReadFrequently: true })!;
    octx.imageSmoothingQuality = 'high';
    const enc = GIFEncoder();
    fctx.clearRect(0, 0, W, H);
    let wait = 0;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i], d = f.dims;
      const saved = f.disposalType === 3 ? fctx.getImageData(0, 0, W, H) : null;
      // Кадр GIF может быть заплаткой поверх предыдущего, с прозрачными пикселями
      if (patch.width !== d.width || patch.height !== d.height) { patch.width = d.width; patch.height = d.height; }
      pctx.putImageData(new ImageData(new Uint8ClampedArray(f.patch), d.width, d.height), 0, 0);
      fctx.drawImage(patch, d.left, d.top);
      wait += f.delay || 100;
      if ((i + 1) % step === 0 || i === frames.length - 1) {
        octx.fillStyle = background;
        octx.fillRect(0, 0, ow, oh);
        octx.drawImage(full, rect.x * ow, rect.y * oh, rect.w * ow, rect.h * oh);
        const rgba = octx.getImageData(0, 0, ow, oh).data;
        const palette = quantize(rgba, 256);
        enc.writeFrame(applyPalette(rgba, palette), ow, oh, { palette, delay: Math.max(20, wait) });
        wait = 0;
      }
      if (f.disposalType === 2) fctx.clearRect(d.left, d.top, d.width, d.height);
      else if (saved) fctx.putImageData(saved, 0, 0);
      if (i % 6 === 5) await tick(); // не замораживать страницу на длинных анимациях
    }
    enc.finish();
    const bytes = enc.bytes();
    if (bytes.length <= maxBytes) return new Blob([bytes], { type: 'image/gif' });
  }
  throw new Error('Анимация получается слишком тяжёлой — выбери GIF покороче или поменьше');
}
