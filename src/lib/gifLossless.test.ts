import { describe, expect, it } from 'vitest';
import { GIFEncoder } from 'gifenc';
import { decompressFrames, parseGIF } from 'gifuct-js';
import { cropGifLossless } from './gifLossless';

/** Тестовый GIF: шум из многих цветов (чтобы словарь LZW переполнялся), прозрачность и своя палитра у кадра. */
function sample(W: number, H: number) {
  const enc = GIFEncoder();
  const pal = Array.from({ length: 256 }, (_, i) => [i, (i * 7) & 255, (i * 13) & 255]);
  const pal2 = Array.from({ length: 16 }, (_, i) => [255 - i * 10, i * 9, 40]);
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let f = 0; f < 4; f++) {
    const idx = new Uint8Array(W * H);
    for (let i = 0; i < idx.length; i++) idx[i] = f === 2 ? Math.floor(rnd() * 16) : Math.floor(rnd() * 256);
    if (f === 3) for (let i = 0; i < idx.length; i += 3) idx[i] = 5; // «дыры» на месте прозрачного цвета
    enc.writeFrame(idx, W, H, f === 2 ? { palette: pal2, delay: 70, dispose: 1 } : f === 3 ? { palette: pal, delay: 50, transparent: true, transparentIndex: 5, dispose: 2 } : { palette: pal, delay: 40 });
  }
  enc.finish();
  return enc.bytes();
}

describe('cropGifLossless', () => {
  it('keeps every pixel, palette, delay and transparency of the cropped area', () => {
    const W = 300, H = 200, box = { x: 37, y: 21, w: 211, h: 97 };
    const bytes = sample(W, H);
    const gif = parseGIF(bytes.buffer as ArrayBuffer);
    const src = decompressFrames(gif, true);
    const out = cropGifLossless({ width: W, height: H, gct: gif.gct, frames: src }, box);
    const g2 = parseGIF(out.buffer as ArrayBuffer);
    expect([g2.lsd.width, g2.lsd.height]).toEqual([211, 97]);
    const dst = decompressFrames(g2, true);
    expect(dst.length).toBe(src.length);
    for (let f = 0; f < src.length; f++) {
      expect(dst[f].delay).toBe(src[f].delay);
      expect(dst[f].disposalType).toBe(src[f].disposalType);
      expect(dst[f].transparentIndex).toBe(src[f].transparentIndex);
      for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
        const a = ((y + box.y) * W + x + box.x) * 4, b = (y * box.w + x) * 4;
        for (let c = 0; c < 4; c++) if (src[f].patch[a + c] !== dst[f].patch[b + c]) throw new Error(`frame ${f} pixel ${x},${y}`);
      }
    }
  });
  it('drops frames outside the area and keeps their time', () => {
    const enc = GIFEncoder();
    const pal = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255]];
    enc.writeFrame(new Uint8Array(40 * 40).fill(1), 40, 40, { palette: pal, delay: 100 });
    enc.writeFrame(new Uint8Array(40 * 40).fill(2), 40, 40, { palette: pal, delay: 100 });
    enc.finish();
    const gif = parseGIF(enc.bytes().buffer as ArrayBuffer);
    const frames = decompressFrames(gif, false);
    frames[1].dims = { left: 0, top: 0, width: 10, height: 10 }; // второй кадр — заплатка в углу
    frames[1].pixels = frames[1].pixels.slice(0, 100);
    const out = cropGifLossless({ width: 40, height: 40, gct: gif.gct, frames }, { x: 20, y: 20, w: 20, h: 20 });
    const d = decompressFrames(parseGIF(out.buffer as ArrayBuffer), false);
    expect(d.length).toBe(1);
    expect(d[0].delay).toBe(200);
  });
});
