// Обрезка GIF без пересжатия: так же делают сервисы вроде gifsicle. Кадры не перерисовываются и не
// переводятся в новую палитру — из каждого кадра вырезается нужный прямоугольник номеров цветов, палитры,
// задержки и прозрачность остаются оригинальными. Качество как у исходника, и работает за доли секунды.
// Без DOM: модуль проверяется в тестах на Node.

export type Rgb = [number, number, number] | number[];
export interface LosslessFrame {
  dims: { width: number; height: number; top: number; left: number };
  colorTable: Rgb[];
  pixels: ArrayLike<number>;
  delay: number;
  disposalType: number;
  transparentIndex?: number;
}
export interface LosslessSource { width: number; height: number; gct: Rgb[] | null; frames: LosslessFrame[] }
export interface Box { x: number; y: number; w: number; h: number }

const bitsFor = (n: number) => Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));

class Out {
  buf = new Uint8Array(1 << 16);
  n = 0;
  private grow(k: number) {
    if (this.n + k <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.n + k) size *= 2;
    const b = new Uint8Array(size); b.set(this.buf.subarray(0, this.n)); this.buf = b;
  }
  byte(v: number) { this.grow(1); this.buf[this.n++] = v & 255; }
  u16(v: number) { this.byte(v); this.byte(v >> 8); }
  str(s: string) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  table(t: Rgb[], bits: number) { for (let i = 0; i < 1 << bits; i++) { const c = t[i] ?? [0, 0, 0]; this.byte(c[0]); this.byte(c[1]); this.byte(c[2]); } }
  bytes() { return this.buf.slice(0, this.n); }
}

// Словарь LZW: ключ «код-префикс × 256 + номер цвета». Поколение вместо очистки — сброс словаря бесплатный.
let dictCode: Int16Array | null = null, dictGen: Uint32Array | null = null, gen = 0;

/** Сжатие номеров цветов алгоритмом LZW по правилам GIF (как в классическом кодировщике). */
function lzw(out: Out, idx: Uint8Array, minSize: number) {
  if (!dictCode || !dictGen) { dictCode = new Int16Array(4096 * 256); dictGen = new Uint32Array(4096 * 256); }
  const code = dictCode, mark = dictGen;
  const clear = 1 << minSize, eoi = clear + 1;
  let size = minSize + 1, maxCode = (1 << size) - 1, next = clear + 2, resetSize = false;
  let acc = 0, accBits = 0;
  const block = new Uint8Array(255);
  let bl = 0;
  const flushBlock = () => { if (bl) { out.byte(bl); for (let i = 0; i < bl; i++) out.byte(block[i]); bl = 0; } };
  const emit = (c: number) => {
    acc |= c << accBits; accBits += size;
    while (accBits >= 8) { block[bl++] = acc & 255; if (bl === 255) flushBlock(); acc >>>= 8; accBits -= 8; }
    if (next > maxCode || resetSize) {
      if (resetSize) { size = minSize + 1; maxCode = (1 << size) - 1; resetSize = false; }
      else { size++; maxCode = size === 12 ? 4096 : (1 << size) - 1; }
    }
  };
  gen++;
  out.byte(minSize);
  emit(clear);
  if (idx.length) {
    let prefix = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = (prefix << 8) | k;
      if (mark[key] === gen) { prefix = code[key]; continue; }
      emit(prefix);
      prefix = k;
      if (next < 4096) { code[key] = next++; mark[key] = gen; }
      else { gen++; next = clear + 2; resetSize = true; emit(clear); }
    }
    emit(prefix);
  }
  emit(eoi);
  if (accBits > 0) { block[bl++] = acc & 255; if (bl === 255) flushBlock(); }
  flushBlock();
  out.byte(0);
}

/** Вырезать box (в пикселях исходника) из каждого кадра. */
export function cropGifLossless(src: LosslessSource, box: Box): Uint8Array {
  const sx = Math.max(0, Math.round(box.x)), sy = Math.max(0, Math.round(box.y));
  const sw = Math.min(src.width - sx, Math.round(box.w)), sh = Math.min(src.height - sy, Math.round(box.h));
  if (sw < 1 || sh < 1) throw new Error('Пустая область обрезки');
  const out = new Out();
  out.str('GIF89a');
  out.u16(sw); out.u16(sh);
  const gBits = src.gct ? bitsFor(src.gct.length) : 0;
  out.byte(src.gct ? 0x80 | (7 << 4) | (gBits - 1) : 0);
  out.byte(0); out.byte(0);
  if (src.gct) out.table(src.gct, gBits);
  out.byte(0x21); out.byte(0xff); out.byte(11); out.str('NETSCAPE2.0'); out.byte(3); out.byte(1); out.u16(0); out.byte(0);

  // Кадры вне области не пишем, их время добавляем к предыдущему кадру
  type Rec = { f: LosslessFrame; x0: number; y0: number; w: number; h: number; delay: number };
  const recs: Rec[] = [];
  for (const f of src.frames) {
    const d = f.dims;
    const x0 = Math.max(d.left, sx), y0 = Math.max(d.top, sy);
    const x1 = Math.min(d.left + d.width, sx + sw), y1 = Math.min(d.top + d.height, sy + sh);
    if (x1 <= x0 || y1 <= y0) { if (recs.length) recs[recs.length - 1].delay += f.delay; continue; }
    recs.push({ f, x0, y0, w: x1 - x0, h: y1 - y0, delay: f.delay });
  }
  for (const { f, x0, y0, w, h, delay } of recs) {
    const t = f.transparentIndex, hasT = typeof t === 'number' && t >= 0;
    out.byte(0x21); out.byte(0xf9); out.byte(4);
    out.byte(((f.disposalType & 7) << 2) | (hasT ? 1 : 0));
    out.u16(Math.max(2, Math.round(delay / 10)));
    out.byte(hasT ? t : 0); out.byte(0);
    const local = !src.gct || f.colorTable !== src.gct;
    const bits = local ? bitsFor(f.colorTable.length) : gBits;
    out.byte(0x2c); out.u16(x0 - sx); out.u16(y0 - sy); out.u16(w); out.u16(h);
    out.byte(local ? 0x80 | (bits - 1) : 0);
    if (local) out.table(f.colorTable, bits);
    const idx = new Uint8Array(w * h), fw = f.dims.width, top = f.dims.top, left = f.dims.left;
    for (let y = 0; y < h; y++) {
      const row = (y0 + y - top) * fw + (x0 - left);
      for (let x = 0; x < w; x++) idx[y * w + x] = f.pixels[row + x];
    }
    lzw(out, idx, Math.max(2, bits));
  }
  out.byte(0x3b);
  return out.bytes();
}
