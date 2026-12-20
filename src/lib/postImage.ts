// Картинки публикаций: сжимаем в браузере (до 1920 px по большей стороне, WebP или JPEG до ~590 КБ)
// и отправляем байты на сервер. Ответ — ключ и адрес картинки.
import { ApiError } from './api';
import { POST_IMAGE_MAX_BYTES } from '../../shared/news';

export interface UploadedImage { key: string; url: string; width: number; height: number }

const MAX_SIDE = 1920;
const LIMIT = POST_IMAGE_MAX_BYTES - 10 * 1024;

async function load(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('Не получилось открыть картинку: нужен JPEG, PNG, WebP или GIF');
  } finally {
    // Картинка уже декодирована — адрес больше не нужен
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  const as = (type: string, q: number) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, q));
  for (const q of [0.86, 0.78, 0.68, 0.58, 0.48]) {
    let b = await as('image/webp', q);
    if (!b || b.type !== 'image/webp') b = await as('image/jpeg', q);
    if (b && b.size <= LIMIT) return b;
  }
  throw new Error('Картинка слишком тяжёлая даже после сжатия');
}

export async function uploadPostImage(file: Blob): Promise<UploadedImage> {
  if (!file.type.startsWith('image/')) throw new Error('Это не картинка');
  if (file.size > 25 * 1024 * 1024) throw new Error('Файл больше 25 МБ — выбери картинку поменьше');
  const img = await load(file);
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const blob = await encode(c);
  const res = await fetch('/api/post-images', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': blob.type }, body: blob });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, j?.error || 'Не удалось загрузить картинку');
  return j as UploadedImage;
}
