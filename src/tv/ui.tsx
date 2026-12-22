// Общие детали ТВ-версии: подсветка фоном, карточки, ряды, кнопки, панели.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { I } from '../components/ui';
import { focusFirst } from './nav';

// ---------- Фон: постер того, на чём фокус (размытый, затемнённый) ----------
let light: string | null = null;
const subs = new Set<() => void>();
export function setLight(src: string | null | undefined) {
  if (!src || src === light) return;
  light = src;
  subs.forEach((f) => f());
}
const useLight = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => light);

/** Два слоя меняются плавно. Размываем уменьшенный слой и растягиваем — так легче для слабых ТВ-процессоров. */
export function Backdrop() {
  const src = useLight();
  const [layers, setLayers] = useState<{ a: string | null; b: string | null; top: 'a' | 'b' }>({ a: null, b: null, top: 'a' });
  useEffect(() => {
    if (!src) return;
    const t = window.setTimeout(() => {
      const img = new Image();
      img.onload = img.onerror = () => setLayers((l) => (l.top === 'a' ? { ...l, b: src, top: 'b' } : { ...l, a: src, top: 'a' }));
      img.src = src;
    }, 180);
    return () => window.clearTimeout(t);
  }, [src]);
  return (
    <div className="tv-bg" aria-hidden="true">
      {(['a', 'b'] as const).map((k) => (
        <div key={k} className={'tv-bg-layer' + (layers.top === k ? ' on' : '')} style={layers[k] ? { backgroundImage: `url("${layers[k]}")` } : undefined} />
      ))}
      <div className="tv-bg-shade" />
    </div>
  );
}

// ---------- Кнопки ----------
type BtnProps = { children: ReactNode; onClick?: () => void; to?: string; href?: string; kind?: 'primary' | 'ghost'; icon?: ReactNode; autoFocus?: boolean; top?: boolean; disabled?: boolean; label?: string };
export function Btn({ children, onClick, to, href, kind = 'ghost', icon, autoFocus, top, disabled, label }: BtnProps) {
  const nav = useNavigate();
  const go = () => { if (href) location.href = href; else if (to) nav(to); else onClick?.(); };
  return (
    <button type="button" className={'tv-btn ' + kind} data-tv="" data-tv-autofocus={autoFocus ? '' : undefined} data-tv-top={top ? '' : undefined} onClick={go} disabled={disabled} aria-label={label}>
      {icon}{children}
    </button>
  );
}

// ---------- Карточка тайтла ----------
export type CardData = { key: string | number; to: string; title: string; poster: string | null; badge?: string | null; note?: string | null; progress?: number | null };
export function Card({ c, autoFocus, wide }: { c: CardData; autoFocus?: boolean; wide?: boolean }) {
  const nav = useNavigate();
  return (
    <button type="button" className={'tv-card' + (wide ? ' wide' : '')} data-tv="" data-tv-autofocus={autoFocus ? '' : undefined} onClick={() => nav(c.to)} onFocus={() => setLight(c.poster)} aria-label={c.title}>
      <span className="tv-card-img">
        {c.poster ? <img src={c.poster} alt="" loading="lazy" decoding="async" /> : <span className="tv-card-empty">{c.title.slice(0, 1)}</span>}
        {c.badge ? <span className="tv-card-badge">{c.badge}</span> : null}
        {c.progress != null ? <span className="tv-card-prog"><i style={{ width: Math.min(100, Math.max(0, c.progress * 100)) + '%' }} /></span> : null}
      </span>
      <span className="tv-card-title">{c.title}</span>
      {c.note ? <span className="tv-card-note">{c.note}</span> : null}
    </button>
  );
}

/** Горизонтальный ряд карточек. */
export function Shelf({ title, items, loading, empty, first }: { title: string; items: CardData[] | null | undefined; loading?: boolean; empty?: string; first?: boolean }) {
  if (!loading && items && !items.length && !empty) return null;
  return (
    <section className="tv-shelf" data-tv-row="">
      <h2 className="tv-shelf-title">{title}</h2>
      <div className="tv-track" data-tv-track="">
        {loading && !items ? Array.from({ length: 7 }, (_, i) => <span key={i} className="tv-card ghost"><span className="tv-card-img" /></span>) : null}
        {items?.map((c, i) => <Card key={c.key} c={c} autoFocus={first && i === 0} />)}
        {items && !items.length && empty ? <p className="tv-empty">{empty}</p> : null}
      </div>
    </section>
  );
}

/** Сетка карточек; дошли до последних рядов — onEnd подгружает ещё. */
export function Grid({ items, onEnd, cols = 7, empty }: { items: CardData[]; onEnd?: () => void; cols?: number; empty?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !onEnd) return;
    const on = (e: FocusEvent) => {
      const kids = Array.from(el.children);
      const i = kids.indexOf((e.target as HTMLElement).closest('.tv-card') as Element);
      if (i >= 0 && i >= kids.length - cols * 2) onEnd();
    };
    el.addEventListener('focusin', on);
    return () => el.removeEventListener('focusin', on);
  }, [onEnd, cols, items.length]);
  if (!items.length && empty) return <p className="tv-empty">{empty}</p>;
  return (
    <div ref={ref} className="tv-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items.map((c) => <Card key={c.key} c={c} />)}
    </div>
  );
}

/** Ряд вкладок: фокус сразу переключает (как на ТВ), ОК тоже. */
export function Tabs<T extends string>({ items, value, onChange, top = true }: { items: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; top?: boolean }) {
  return (
    <div className="tv-tabs" role="tablist" data-tv-row="">
      {items.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === value} className={'tv-tab' + (t.id === value ? ' on' : '')} data-tv="" data-tv-top={top ? '' : undefined}
          data-tv-autofocus={t.id === value ? '' : undefined} onClick={() => onChange(t.id)}>
          {t.label}{t.count != null ? <span className="tv-tab-n">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Панель справа поверх экрана (выбор статуса, жанра). Фокус не выходит наружу; «Назад» закрывает. */
export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef<Element | null>(document.activeElement);
  useEffect(() => {
    const prev = back.current as HTMLElement | null;
    focusFirst(ref.current!);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.key === 'Backspace' || e.keyCode === 461 || e.keyCode === 10009) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); prev?.focus?.({ preventScroll: true }); };
  }, [onClose]);
  return (
    <div className="tv-sheet-wrap" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tv-sheet" ref={ref} data-tv-trap="" role="dialog" aria-label={title}>
        <h2 className="tv-sheet-title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Option({ children, on, onClick, autoFocus }: { children: ReactNode; on?: boolean; onClick: () => void; autoFocus?: boolean }) {
  return (
    <button type="button" className={'tv-opt' + (on ? ' on' : '')} data-tv="" data-tv-autofocus={autoFocus || on ? '' : undefined} onClick={onClick} aria-pressed={on}>
      <span>{children}</span>{on ? <I.check size={28} /> : null}
    </button>
  );
}

export function Loading() {
  return <div className="tv-loading" role="status" aria-label="Загрузка"><span /><span /><span /></div>;
}

export function Problem({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="tv-problem" role="alert">
      <p>{text}</p>
      {retry ? <Btn kind="primary" icon={<I.refresh size={26} />} onClick={retry} autoFocus>Повторить</Btn> : null}
    </div>
  );
}
