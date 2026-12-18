// Загрузка своей аватарки: выбор файла, обрезка по кругу (перетаскивание и масштаб), сжатие в браузере.
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api';
import { FilePick } from './ds';
import { I, Modal } from './ui';

const STAGE = 280;      // сторона области обрезки на экране
const OUT = 512;        // сторона готовой картинки
const MAX_BYTES = 290 * 1024;
const MAX_INPUT = 15 * 1024 * 1024;

async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  const as = (type: string, q: number) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, q));
  // WebP, а если браузер его не кодирует — JPEG; качество снижаем, пока файл не уложится в лимит
  for (const q of [0.88, 0.8, 0.7, 0.6, 0.5]) {
    let b = await as('image/webp', q);
    if (!b || b.type !== 'image/webp') b = await as('image/jpeg', q);
    if (b && b.size <= MAX_BYTES) return b;
  }
  throw new Error('Не удалось сжать картинку');
}

export function AvatarEditor({ file, onClose, onSaved }: { file: File; onClose: () => void; onSaved: (url: string) => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    if (file.size > MAX_INPUT) { setError('Файл больше 15 МБ — выбери картинку поменьше'); return; }
    if (!/^image\/(jpeg|png|webp|gif|avif|bmp)$/.test(file.type)) { setError('Нужна картинка: JPG, PNG, WebP или GIF'); return; }
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => { setImg(i); setZoom(1); setPos({ x: 0, y: 0 }); };
    i.onerror = () => setError('Не получилось открыть картинку');
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Базовый масштаб: картинка целиком закрывает круг
  const base = img ? STAGE / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const scale = base * zoom;
  const w = img ? img.naturalWidth * scale : 0, h = img ? img.naturalHeight * scale : 0;
  const clamp = (p: { x: number; y: number }, s = scale) => {
    if (!img) return p;
    const mx = Math.max(0, (img.naturalWidth * s - STAGE) / 2), my = Math.max(0, (img.naturalHeight * s - STAGE) / 2);
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };
  const setZ = (z: number) => { const nz = Math.min(4, Math.max(1, z)); setZoom(nz); setPos((p) => clamp(p, base * nz)); };

  const save = async () => {
    if (!img) return;
    setBusy(true);
    setError('');
    try {
      const c = document.createElement('canvas');
      c.width = OUT; c.height = OUT;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      const k = OUT / STAGE;
      ctx.fillStyle = '#17141f';
      ctx.fillRect(0, 0, OUT, OUT);
      ctx.drawImage(img, (STAGE / 2 - w / 2 + pos.x) * k, (STAGE / 2 - h / 2 + pos.y) * k, w * k, h * k);
      const blob = await encode(c);
      const res = await fetch('/api/me/avatar', { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': blob.type }, body: blob });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new ApiError(res.status, j?.error || 'Не удалось загрузить');
      onSaved(j.avatar);
    } catch (e: any) {
      setError(e.message || 'Не удалось загрузить');
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 6;
    const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (d) { e.preventDefault(); setPos((p) => clamp({ x: p.x + d[0], y: p.y + d[1] })); }
    if (e.key === '+' || e.key === '=') setZ(zoom + 0.1);
    if (e.key === '-') setZ(zoom - 0.1);
  };

  return (
    <Modal onClose={onClose} label="Новая аватарка" title="Новая аватарка" size="sm">
      {error && !img ? <div className="notice-err"><I.alert size={16} />{error}</div> : null}
      {img ? (
        <div className="col" style={{ gap: 16, alignItems: 'center' }}>
          <div className="crop" style={{ width: STAGE, height: STAGE }} tabIndex={0} role="application" aria-label="Положение картинки: стрелки двигают, плюс и минус меняют масштаб" onKeyDown={onKey}
            onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; }}
            onPointerMove={(e) => { const d = drag.current; if (d) setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y })); }}
            onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
            onWheel={(e) => setZ(zoom - Math.sign(e.deltaY) * 0.1)}>
            <img src={img.src} alt="" draggable={false} style={{ width: w, height: h, transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))` }} />
            <div className="crop-mask" aria-hidden="true" />
          </div>
          <div className="row" style={{ gap: 10, width: STAGE }}>
            <I.image size={14} className="faint" />
            <input type="range" className="range" min={1} max={4} step={0.01} value={zoom} aria-label="Масштаб" style={{ ['--p' as string]: `${((zoom - 1) / 3) * 100}%` }} onChange={(e) => setZ(Number(e.target.value))} />
            <I.image size={20} className="faint" />
          </div>
          <span className="faint" style={{ fontSize: 12, textAlign: 'center' }}>Перетащи картинку, чтобы выбрать, что попадёт в круг</span>
          {error ? <div className="notice-err" style={{ alignSelf: 'stretch' }}><I.alert size={16} />{error}</div> : null}
        </div>
      ) : !error ? <div className="skeleton" style={{ width: STAGE, height: STAGE, borderRadius: '50%', alignSelf: 'center' }} /> : null}
      <div className="row modal-actions">
        <button className="btn ghost" onClick={onClose}>Отмена</button>
        <button className="btn primary" disabled={!img} aria-busy={busy} onClick={save}>Сохранить</button>
      </div>
    </Modal>
  );
}

/** Блок аватарки в настройках: превью, загрузка (кнопка или перетаскивание) и удаление. */
export function AvatarField({ avatar, name, onChange, disabled }: { avatar: string | null; name: string; onChange: (url: string | null) => void; disabled?: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const letter = Array.from(name || 'N')[0]?.toUpperCase() || 'N';
  const remove = async () => {
    setBusy(true);
    try { await fetch('/api/me/avatar', { method: 'DELETE', credentials: 'same-origin' }); onChange(null); } finally { setBusy(false); }
  };
  return (
    <div className="ava-field">
      <div className="ava-preview">
        {avatar ? <img src={avatar} alt="Текущая аватарка" /> : <span aria-hidden="true">{letter}</span>}
      </div>
      <div className="col" style={{ gap: 10, flex: 1, minWidth: 0 }}>
        <FilePick accept="image/jpeg,image/png,image/webp,image/gif" onFile={setFile} disabled={disabled} className="ava-drop">
          <I.upload size={18} />
          <span><b style={{ color: 'var(--text)' }}>Загрузить фото</b> или перетащи сюда</span>
          <span className="faint" style={{ fontSize: 12 }}>JPG, PNG, WebP или GIF до 15 МБ — обрежем и сожмём сами</span>
        </FilePick>
        {avatar ? <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} disabled={disabled} aria-busy={busy} onClick={remove}><I.trash size={14} />Удалить фото</button> : null}
      </div>
      {file ? <AvatarEditor file={file} onClose={() => setFile(null)} onSaved={(url) => { setFile(null); onChange(url); }} /> : null}
    </div>
  );
}
