import { createPortal } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type SVGProps } from 'react';
import type { Status } from '../../shared/types';
import { STATUS_LABEL } from '../../shared/types';

// ---------- Иконки (обводка 2px, 24×24) ----------
type IP = SVGProps<SVGSVGElement> & { size?: number };
const Svg = ({ size = 18, children, ...p }: IP & { children: ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);
export const I = {
  play: (p: IP) => <Svg {...p} fill="currentColor" stroke="none"><path d="M7 4.5v15l12-7.5z" /></Svg>,
  plus: (p: IP) => <Svg {...p} strokeWidth={2.5}><path d="M12 5v14M5 12h14" /></Svg>,
  x: (p: IP) => <Svg {...p} strokeWidth={2.4}><path d="M7 7l10 10M17 7L7 17" /></Svg>,
  check: (p: IP) => <Svg {...p} strokeWidth={3}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>,
  checks: (p: IP) => <Svg {...p} strokeWidth={2.6}><path d="M1.5 12.8l4.2 4.2L14.5 7.5M11 16.6l.4.4L21.5 7.5" /></Svg>,
  star: (p: IP) => <Svg {...p} fill="currentColor" stroke="none"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></Svg>,
  starLine: (p: IP) => <Svg {...p}><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></Svg>,
  search: (p: IP) => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Svg>,
  grid: (p: IP) => <Svg {...p} fill="currentColor" stroke="none"><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></Svg>,
  list: (p: IP) => <Svg {...p} fill="currentColor" stroke="none"><rect x="3" y="4" width="18" height="4" rx="1.5" /><rect x="3" y="10" width="18" height="4" rx="1.5" /><rect x="3" y="16" width="18" height="4" rx="1.5" /></Svg>,
  right: (p: IP) => <Svg {...p} strokeWidth={2.5}><path d="M9 6l6 6-6 6" /></Svg>,
  left: (p: IP) => <Svg {...p} strokeWidth={2.5}><path d="M15 6l-6 6 6 6" /></Svg>,
  chevron: (p: IP) => <Svg {...p} strokeWidth={2.5}><path d="M6 9l6 6 6-6" /></Svg>,
  bell: (p: IP) => <Svg {...p}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></Svg>,
  eyeOff: (p: IP) => <Svg {...p}><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7 1.9 0 3.6-.6 5-1.5" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></Svg>,
  refresh: (p: IP) => <Svg {...p}><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v5h-5" /></Svg>,
  copy: (p: IP) => <Svg {...p}><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></Svg>,
  trash: (p: IP) => <Svg {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>,
  edit: (p: IP) => <Svg {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /></Svg>,
  send: (p: IP) => <Svg {...p}><path d="M21 3L3 11l7 3 3 7z" /><path d="M21 3l-11 11" /></Svg>,
  external: (p: IP) => <Svg {...p}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></Svg>,
  clock: (p: IP) => <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Svg>,
  chat: (p: IP) => <Svg {...p}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z" /></Svg>,
  heart: (p: IP) => <Svg {...p}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></Svg>,
  heartFill: (p: IP) => <Svg {...p} fill="currentColor"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></Svg>,
  /** Разбитое сердце — «не нравится» (пара к heart). */
  heartCrack: (p: IP) => <Svg {...p}><path d="M11.3 7.4A4 4 0 0 0 4.3 10.2c0 4.8 4.9 8.6 6.5 9.6L10 15.4l1.9-2.6-2.2-2.5z" /><path d="M14.3 7.4A4 4 0 0 1 19.7 10.2c0 4.8-4.9 8.6-6.5 9.6l-.8-4.4 1.9-2.6-2.2-2.5z" /></Svg>,
  heartCrackFill: (p: IP) => <Svg {...p} fill="currentColor" strokeWidth={0.8}><path d="M11.3 7.4A4 4 0 0 0 4.3 10.2c0 4.8 4.9 8.6 6.5 9.6L10 15.4l1.9-2.6-2.2-2.5z" /><path d="M14.3 7.4A4 4 0 0 1 19.7 10.2c0 4.8-4.9 8.6-6.5 9.6l-.8-4.4 1.9-2.6-2.2-2.5z" /></Svg>,
  reply: (p: IP) => <Svg {...p}><path d="M10 8L5 12.5 10 17" /><path d="M5 12.5h9a5 5 0 0 1 5 5V19" /></Svg>,
  flag: (p: IP) => <Svg {...p}><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></Svg>,
  more: (p: IP) => <Svg {...p} fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></Svg>,
  shuffle: (p: IP) => <Svg {...p}><path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c1.6 0 2.7-1 3.6-2.4M14 9.4C15 8 16 7 17 7h3M18 4l3 3-3 3M18 14l3 3-3 3" /></Svg>,
  paste: (p: IP) => <Svg {...p}><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V3h6v1M9 10h6M9 14h6" /></Svg>,
  calendar: (p: IP) => <Svg {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Svg>,
  info: (p: IP) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.1" strokeWidth={2.4} /></Svg>,
  alert: (p: IP) => <Svg {...p}><path d="M12 3.5l9.5 16.5h-19z" /><path d="M12 10v4.5M12 17.4v.1" strokeWidth={2.4} /></Svg>,
  checkCircle: (p: IP) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M8 12.3l2.8 2.8L16.2 9.5" /></Svg>,
  upload: (p: IP) => <Svg {...p}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 15v3.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V15" /></Svg>,
  image: (p: IP) => <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="9.5" r="1.8" /><path d="M21 15.5l-5-5L5 20" /></Svg>,
  globe: (p: IP) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" /></Svg>,
  lock: (p: IP) => <Svg {...p}><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></Svg>,
  eye: (p: IP) => <Svg {...p}><path d="M2 12c1.5-3.5 5.5-7 10-7s8.5 3.5 10 7c-1.5 3.5-5.5 7-10 7S3.5 15.5 2 12z" /><circle cx="12" cy="12" r="3" /></Svg>,
  user: (p: IP) => <Svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></Svg>,
  users: (p: IP) => <Svg {...p}><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M15.5 5.2a3.4 3.4 0 0 1 0 6.6M18 14.2A6 6 0 0 1 21.5 20" /></Svg>,
  gear: (p: IP) => <Svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></Svg>,
  logout: (p: IP) => <Svg {...p}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" /></Svg>,
  menu: (p: IP) => <Svg {...p} strokeWidth={2.2}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>,
  home: (p: IP) => <Svg {...p}><path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19.5z" /></Svg>,
  compass: (p: IP) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></Svg>,
  bookmark: (p: IP) => <Svg {...p}><path d="M6 4h12v17l-6-4-6 4z" /></Svg>,
  sort: (p: IP) => <Svg {...p}><path d="M7 4v16M3.5 16.5L7 20l3.5-3.5M17 20V4M13.5 7.5L17 4l3.5 3.5" /></Svg>,
  camera: (p: IP) => <Svg {...p}><path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><circle cx="12" cy="13" r="3.5" /></Svg>,
  smile: (p: IP) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5v.1M15 9.5v.1" strokeWidth={2.4} /></Svg>,
  pin: (p: IP) => <Svg {...p}><path d="M12 21s-6.5-6.2-6.5-11.5a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.3" /></Svg>,
  sparkle: (p: IP) => <Svg {...p}><path d="M12 3l1.8 5.4L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.6z" /><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" /></Svg>,
  trophy: (p: IP) => <Svg {...p}><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20.5h7M9.5 17h5" /></Svg>,
  layers: (p: IP) => <Svg {...p}><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></Svg>,
  undo: (p: IP) => <Svg {...p}><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Svg>,
  link: (p: IP) => <Svg {...p}><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" /><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></Svg>,
  flame: (p: IP) => <Svg {...p}><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.2 1.8 1 2.8 2 3 0-3 0-5.5 1-8.5z" /></Svg>,
  bolt: (p: IP) => <Svg {...p}><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></Svg>,
  medal: (p: IP) => <Svg {...p}><circle cx="12" cy="15" r="6" /><path d="M8.5 10L6 3h4l2 5M15.5 10L18 3h-4l-2 5" /><path d="M12 12.5l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 14.6l2-.3z" strokeWidth={1.2} /></Svg>,
  chart: (p: IP) => <Svg {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Svg>,
  palette: (p: IP) => <Svg {...p}><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.5 0-1.2-1-1.5-1-2.5s.7-1.5 1.7-1.5H16a5 5 0 0 0 5-5c0-4-4-7.5-9-7.5z" /><circle cx="7.5" cy="11" r="1.2" /><circle cx="10" cy="7" r="1.2" /><circle cx="14.5" cy="7" r="1.2" /></Svg>,
  shield: (p: IP) => <Svg {...p}><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></Svg>,
  megaphone: (p: IP) => <Svg {...p}><path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1z" /><path d="M17 8.5a4 4 0 0 1 0 7M7 15l1.5 5" /></Svg>,
  pen: (p: IP) => <Svg {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></Svg>,
  drag: (p: IP) => <Svg {...p} fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></Svg>,
  up: (p: IP) => <Svg {...p}><path d="M6 15l6-6 6 6" /></Svg>,
  down: (p: IP) => <Svg {...p}><path d="M6 9l6 6 6-6" /></Svg>,
  target: (p: IP) => <Svg {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></Svg>,
  moon: (p: IP) => <Svg {...p}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></Svg>,
  film: (p: IP) => <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></Svg>,
};

// ---------- Постер с откатом на полноразмерный jpg ----------
export function Poster({ src, alt, className, style }: { src: string | null | undefined; alt: string; className?: string; style?: React.CSSProperties }) {
  const [s, setS] = useState(src || '');
  useEffect(() => {
    setS(src || '');
  }, [src]);
  if (!s) return <div className={'poster ' + (className || '')} style={style} role="img" aria-label={alt} />;
  return (
    <img
      src={s}
      alt={alt}
      loading="lazy"
      className={'poster ' + (className || '')}
      style={style}
      onError={() => {
        const full = s.replace('/posters/big/', '/posters/full/').replace(/\.webp$/, '.jpg');
        setS(full !== s ? full : '');
      }}
    />
  );
}

/** Подсветка страницы размытым постером текущего тайтла. Зерно — только в слайдере главной. */
export function Ambient({ src }: { src?: string | null }) {
  return (
    <>
      {src ? <img className="ambient" src={src} alt="" aria-hidden="true" /> : null}
      <div className="ambient-fade" />
    </>
  );
}

export function Switch({ on }: { on: boolean }) {
  return <span className={'switch' + (on ? ' on' : '')} aria-hidden="true" />;
}

const STATUS_CLASS: Record<Status, string> = { watching: 'red', planned: 'white', completed: 'green', paused: 'outline', dropped: 'outline' };
export function StatusChip({ status, episode, total, className }: { status: Status; episode?: number; total?: number | null; className?: string }) {
  const tail = status === 'watching' && episode ? ` · ${episode}${total ? '/' + total : ''}` : '';
  return <span className={`chip ${STATUS_CLASS[status]} ${className || ''}`}>{STATUS_LABEL[status] + tail}</span>;
}

export function Skeleton({ h = 20, w = '100%', r }: { h?: number | string; w?: number | string; r?: number }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} />;
}

// ---------- Уведомления внизу экрана ----------
type ToastKind = 'info' | 'success' | 'error';
type ToastT = { text: string; kind?: ToastKind; action?: { label: string; run: () => void } };
const ToastCtx = createContext<(t: ToastT | string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

/** Похоже на ошибку — показываем красным, даже если вызвали без kind. */
const looksLikeError = (t: string) => /^(не удалось|ошибка|нужно войти|слишком|что-то сломалось|нет такого|некорректн|проверь)/i.test(t.trim());

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<(ToastT & { id: number; out?: boolean })[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, number>());
  const drop = useCallback((id: number) => {
    setList((l) => l.map((t) => (t.id === id ? { ...t, out: true } : t)));
    window.setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 200);
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
  }, []);
  const arm = useCallback((id: number, ms: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.set(id, window.setTimeout(() => drop(id), ms));
  }, [drop]);
  const show = useCallback((x: ToastT | string) => {
    const t: ToastT = typeof x === 'string' ? { text: x } : x;
    const kind = t.kind ?? (looksLikeError(t.text) ? 'error' : 'info');
    const id = ++seq.current;
    setList((l) => [...l.filter((o) => o.text !== t.text).slice(-2), { ...t, kind, id }]);
    arm(id, t.action ? 7000 : kind === 'error' ? 6000 : 4000);
  }, [arm]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toasts" aria-live="polite" aria-relevant="additions">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.kind}${t.out ? ' out' : ''}`} role={t.kind === 'error' ? 'alert' : 'status'}
            onPointerEnter={() => window.clearTimeout(timers.current.get(t.id))} onPointerLeave={() => arm(t.id, 2500)}>
            <span className="toast-ico" aria-hidden="true">{t.kind === 'error' ? <I.alert size={17} /> : t.kind === 'success' ? <I.checkCircle size={17} /> : <I.info size={17} />}</span>
            <span className="toast-text">{t.text}</span>
            {t.action ? <button className="toast-act" onClick={() => { t.action!.run(); drop(t.id); }}>{t.action.label}</button> : null}
            <button className="toast-x" aria-label="Закрыть уведомление" onClick={() => drop(t.id)}><I.x size={13} /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Модальное окно: фокус внутри окна, Esc и клик по фону закрывают, прокрутка страницы на это время заблокирована.
 *  На телефоне окно выезжает снизу. */
export function Modal({ children, onClose, label, title, size = 'md' }: { children: ReactNode; onClose: () => void; label: string; title?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      // Ловушка фокуса: Tab не уходит за пределы окна
      const f = [...box.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]):not([hidden]), textarea:not([disabled]), select, [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', k);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!box.current?.contains(document.activeElement)) {
      // Сначала явный autofocus, потом поле ввода, потом главная кнопка — но не крестик закрытия
      const auto = ['[autofocus]', 'input:not([type=hidden]):not([hidden])', 'textarea', 'button.primary', '.modal-actions button', '[role=application]']
        .map((q) => box.current?.querySelector<HTMLElement>(q)).find(Boolean);
      (auto ?? box.current)?.focus();
    }
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = overflow; before?.focus?.(); };
  }, []);
  // Портал в body: окно не зависит от стилей и прокрутки родителей
  return createPortal(
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className={'modal ' + size} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {title !== undefined ? (
          <div className="modal-head">
            <h2 className="h3">{title}</h2>
            <button type="button" className="icon-btn sm" aria-label="Закрыть" onClick={onClose}><I.x size={15} /></button>
          </div>
        ) : null}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Загрузка данных с перезапросом. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null); // HTTP-статус ошибки, если сервер ответил
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);
  // Сменились параметры (другой тайтл) — старые данные сразу убираем, чтобы не показывать чужое
  const key = JSON.stringify(deps);
  const lastKey = useRef(key);
  useEffect(() => {
    let alive = true;
    if (lastKey.current !== key) {
      lastKey.current = key;
      setData(null);
    }
    setLoading(true);
    setError(null);
    setStatus(null);
    fn()
      .then((d) => alive && setData(d))
      .catch((e) => { if (alive) { setError(e.message || 'Ошибка'); setStatus(typeof e?.status === 'number' ? e.status : null); } })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, setData, error, status, loading, reload: () => setN((x) => x + 1) };
}

export function ErrorBox({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="empty">
      <div className="err" style={{ marginBottom: retry ? 12 : 0 }}>{text}</div>
      {retry ? <button className="btn ghost sm" onClick={retry}>Попробовать ещё раз</button> : null}
    </div>
  );
}
