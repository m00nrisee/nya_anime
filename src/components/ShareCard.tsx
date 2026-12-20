import { useEffect, useState } from 'react';
import type { TierList } from '../../shared/communityPlus';
import { I, Modal, useToast } from './ui';

// Карточки для соцсетей: картинка 1080×1350 рисуется в браузере на canvas.
// Постеры Yummy отдаются с Access-Control-Allow-Origin: *, поэтому canvas не «пачкается».
type Props =
  | { kind: 'done'; title: string; poster: string | null; score?: number | null; episodes?: number | null; user?: string | null }
  | { kind: 'profile'; name: string; handle: string; stats: { label: string; value: string }[]; posters: (string | null)[] }
  | { kind: 'tierlist'; tierlist: TierList }
  | { kind: 'wrapped'; year: number; persona?: string | null; stats: { label: string; value: string }[]; posters: (string | null)[]; main?: string | null; genre?: string | null };

const W = 1080, H = 1350;
const BG = '#17141f', ACCENT = '#ff5a6e', TEXT = '#f4f1fa', FAINT = '#a59fb3';
const FONT = 'Onest, system-ui, sans-serif';

const fix = (p: string | null | undefined) => (p ? (p.startsWith('//') ? 'https:' + p : p) : null);
function loadImg(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((res) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
    window.setTimeout(() => res(null), 8000);
  });
}
function cover(ctx: CanvasRenderingContext2D, im: HTMLImageElement | null, x: number, y: number, w: number, h: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
  if (im) {
    const s = Math.max(w / im.width, h / im.height);
    ctx.drawImage(im, x + (w - im.width * s) / 2, y + (h - im.height * s) / 2, im.width * s, im.height * s);
  } else { ctx.fillStyle = '#2a2434'; ctx.fillRect(x, y, w, h); }
  ctx.restore();
}
/** Перенос текста по словам; возвращает y после последней строки. */
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, maxLines: number) {
  const words = text.split(/\s+/);
  let line = '', n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      if (++n === maxLines) { ctx.fillText(line.replace(/.$/, '…'), x, y); return y + lh; }
      ctx.fillText(line, x, y); y += lh; line = words[i];
    } else line = test;
  }
  if (line) { ctx.fillText(line, x, y); y += lh; }
  return y;
}
function frame(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, 900);
  g.addColorStop(0, '#ff5a6e40'); g.addColorStop(1, '#ff5a6e00');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 52px ${FONT}`; ctx.fillStyle = TEXT; ctx.fillText('Nya', 72, H - 72);
  const w = ctx.measureText('Nya').width;
  ctx.fillStyle = ACCENT; ctx.fillText('.', 72 + w, H - 72);
  ctx.font = `500 30px ${FONT}`; ctx.fillStyle = FAINT; ctx.textAlign = 'right'; ctx.fillText(location.host || 'nyani.uk', W - 72, H - 76); ctx.textAlign = 'left';
}

export async function drawCard(p: Props): Promise<Blob> {
  await document.fonts?.ready;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  frame(ctx);
  if (p.kind === 'done') {
    const im = await loadImg(fix(p.poster));
    cover(ctx, im, 72, 96, 520, 780, 28);
    ctx.fillStyle = ACCENT; ctx.font = `700 34px ${FONT}`;
    ctx.fillText(p.user ? `${p.user} досмотрел(а)` : 'Я досмотрел(а)', 72, 960);
    ctx.fillStyle = TEXT; ctx.font = `800 68px ${FONT}`;
    let y = wrap(ctx, p.title, 72, 1040, W - 144, 78, 2);
    ctx.font = `500 34px ${FONT}`; ctx.fillStyle = FAINT;
    const meta = [p.episodes ? `${p.episodes} серий` : null, p.score ? `моя оценка ${p.score}/10` : null].filter(Boolean).join(' · ');
    if (meta) ctx.fillText(meta, 72, y + 6);
    if (p.score) { ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.roundRect(640, 96, 368, 200, 28); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `800 120px ${FONT}`; ctx.fillText(String(p.score), 680, 240); ctx.font = `600 34px ${FONT}`; ctx.fillText('из 10', 680 + ctx.measureText(String(p.score)).width + 130, 236); }
    void y;
  } else if (p.kind === 'profile') {
    ctx.fillStyle = TEXT; ctx.font = `800 80px ${FONT}`;
    wrap(ctx, p.name, 72, 190, W - 144, 90, 1);
    ctx.fillStyle = FAINT; ctx.font = `500 38px ${FONT}`; ctx.fillText('@' + p.handle, 72, 250);
    const ims = await Promise.all(p.posters.slice(0, 4).map((x) => loadImg(fix(x))));
    ims.forEach((im, i) => cover(ctx, im, 72 + i * 240, 320, 216, 324, 18));
    p.stats.slice(0, 4).forEach((s, i) => {
      const x = 72 + (i % 2) * 480, y = 760 + Math.floor(i / 2) * 200;
      ctx.fillStyle = TEXT; ctx.font = `800 84px ${FONT}`; ctx.fillText(s.value, x, y + 80);
      ctx.fillStyle = FAINT; ctx.font = `500 32px ${FONT}`; ctx.fillText(s.label, x, y + 128);
    });
  } else if (p.kind === 'wrapped') {
    ctx.fillStyle = ACCENT; ctx.font = `700 36px ${FONT}`; ctx.fillText('Мои итоги года', 72, 130);
    ctx.fillStyle = TEXT; ctx.font = `800 200px ${FONT}`; ctx.fillText(String(p.year), 64, 310);
    if (p.persona) { ctx.fillStyle = FAINT; ctx.font = `600 38px ${FONT}`; wrap(ctx, 'Я — ' + p.persona, 72, 372, W - 144, 46, 1); }
    const ims = await Promise.all(p.posters.slice(0, 5).map((x) => loadImg(fix(x))));
    const n = Math.max(1, ims.length), gap = 14, pw = Math.floor((W - 144 - gap * (n - 1)) / Math.max(n, 4));
    ims.forEach((im, i) => cover(ctx, im, 72 + i * (pw + gap), 420, pw, Math.round(pw * 1.5), 18));
    const sy = 420 + Math.round(pw * 1.5) + 50;
    p.stats.slice(0, 4).forEach((s, i) => {
      const x = 72 + (i % 2) * 480, y = sy + Math.floor(i / 2) * 150;
      ctx.fillStyle = TEXT; ctx.font = `800 72px ${FONT}`; ctx.fillText(s.value, x, y + 66);
      ctx.fillStyle = FAINT; ctx.font = `500 30px ${FONT}`; ctx.fillText(s.label, x, y + 108);
    });
    let y = sy + 350;
    ctx.font = `600 32px ${FONT}`;
    if (p.main) { ctx.fillStyle = FAINT; ctx.fillText('Тайтл года', 72, y); ctx.fillStyle = TEXT; ctx.font = `700 40px ${FONT}`; y = wrap(ctx, p.main, 72, y + 50, W - 144, 48, 1); ctx.font = `600 32px ${FONT}`; }
    if (p.genre && y < H - 170) { ctx.fillStyle = FAINT; ctx.fillText('Жанр года: ', 72, y + 14); ctx.fillStyle = ACCENT; ctx.fillText(p.genre, 72 + ctx.measureText('Жанр года: ').width, y + 14); }
  } else {
    const t = p.tierlist;
    ctx.fillStyle = TEXT; ctx.font = `800 60px ${FONT}`;
    wrap(ctx, t.title, 72, 150, W - 144, 70, 1);
    if (t.author) { ctx.fillStyle = FAINT; ctx.font = `500 30px ${FONT}`; ctx.fillText(t.author.displayName, 72, 200); }
    const rows = t.data.tiers.slice(0, 6);
    const rowH = Math.min(220, Math.floor((H - 260 - 160) / Math.max(1, rows.length)) - 10);
    const pw = Math.round(rowH * 0.66), per = Math.floor((W - 144 - 130) / (pw + 8));
    const ims = await Promise.all(rows.flatMap((r) => r.items.slice(0, per)).map((x) => loadImg(fix(x.poster))));
    let k = 0;
    rows.forEach((r, i) => {
      const y = 250 + i * (rowH + 10);
      ctx.fillStyle = r.color; ctx.beginPath(); ctx.roundRect(72, y, 120, rowH, 14); ctx.fill();
      ctx.fillStyle = '#17141f'; ctx.font = `800 ${r.label.length > 3 ? 30 : 56}px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(r.label.slice(0, 8), 132, y + rowH / 2 + (r.label.length > 3 ? 10 : 20)); ctx.textAlign = 'left';
      r.items.slice(0, per).forEach((_, j) => cover(ctx, ims[k++], 202 + j * (pw + 8), y, pw, rowH, 10));
      if (r.items.length > per) { ctx.fillStyle = FAINT; ctx.font = `600 28px ${FONT}`; ctx.fillText('+' + (r.items.length - per), 202 + per * (pw + 8) - 60, y + rowH - 14); }
    });
  }
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Не удалось нарисовать картинку'))), 'image/png'));
}

/** Кнопка «Поделиться картинкой»: предпросмотр, отправка через системное меню или скачивание. */
export function ShareButton(p: Props & { label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={p.className ?? 'btn ghost sm'} onClick={() => setOpen(true)} title="Картинка для соцсетей"><I.image size={14} />{p.label ?? 'Картинка'}</button>
      {open ? <ShareDialog card={p} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ShareDialog({ card, onClose }: { card: Props; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [err, setErr] = useState('');
  const toast = useToast();
  useEffect(() => {
    let u: string | null = null;
    drawCard(card).then((b) => { u = URL.createObjectURL(b); setBlob(b); setUrl(u); }).catch((e) => setErr(e.message || 'Не удалось нарисовать картинку'));
    return () => { if (u) URL.revokeObjectURL(u); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const name = 'nya-' + card.kind + '.png';
  const file = blob ? new File([blob], name, { type: 'image/png' }) : null;
  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const share = async () => {
    try { await navigator.share({ files: [file!] }); } catch (e: any) { if (e?.name !== 'AbortError') toast({ text: 'Не удалось поделиться — скачай картинку', kind: 'error' }); }
  };
  return (
    <Modal onClose={onClose} label="Картинка для соцсетей" title="Картинка для соцсетей" size="sm">
      <div className="col" style={{ gap: 12 }}>
        {err ? <span className="faint">{err}</span> : url ? <img src={url} alt="Предпросмотр картинки" style={{ width: '100%', borderRadius: 12, border: '1px solid var(--border)' }} /> : <div className="skeleton" style={{ aspectRatio: '4 / 5', borderRadius: 12 }} />}
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          {canShare ? <button className="btn ghost sm" onClick={share}><I.send size={14} />Поделиться</button> : null}
          {url ? <a className="btn primary sm" href={url} download={name}>Скачать PNG</a> : null}
        </div>
      </div>
    </Modal>
  );
}
