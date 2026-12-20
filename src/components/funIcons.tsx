// Свои значки вместо эмодзи: та же сетка 24×24, обводка 2px и скругления, что у набора I в ui.tsx.
// Эмодзи-ключи реакций (MOMENT_EMOJI) хранятся в базе как есть, а на экране рисуются этими значками.
import type { ReactNode, SVGProps } from 'react';
import type { MomentEmoji } from '../../shared/communityPlus';
import type { ViewerType } from '../../shared/fun';

type IP = SVGProps<SVGSVGElement> & { size?: number };
const Svg = ({ size = 18, children, ...p }: IP & { children: ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
);

export const FI = {
  /** Мишень со стрелкой — ставка на оценку. */
  bet: (p: IP) => <Svg {...p}><circle cx="11" cy="13" r="8" /><circle cx="11" cy="13" r="4" /><path d="M11 13l9-9M16 4h4v4" /></Svg>,
  /** Песочные часы — капсула времени. */
  hourglass: (p: IP) => <Svg {...p}><path d="M6 3h12M6 21h12M7 3v3a5 5 0 0 0 5 5 5 5 0 0 0 5-5V3M7 21v-3a5 5 0 0 1 5-5 5 5 0 0 1 5 5v3" /><path d="M10 18h4" /></Svg>,
  /** Клетчатый флаг — гонка. */
  finish: (p: IP) => <Svg {...p}><path d="M5 21V4" /><path d="M5 4h14v9H5" /><path d="M9.7 4v9M14.3 4v9M5 8.5h14" strokeWidth={1.4} /></Svg>,
  /** Корона. */
  crown: (p: IP) => <Svg {...p}><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" /><path d="M5 19h14" /></Svg>,
  /** Сердце со стрелой — любимый персонаж. */
  heartArrow: (p: IP) => <Svg {...p}><path d="M12 20s-7-4.4-7-9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.4C19 15.6 12 20 12 20z" /><path d="M3 4l6 6M3 4v3M3 4h3M21 20l-4-4" /></Svg>,
  /** Росток — пустое кладбище. */
  sprout: (p: IP) => <Svg {...p}><path d="M12 21v-9" /><path d="M12 12C12 7 8.5 5 4 5c0 4.5 3 7 8 7zM12 14c0-4 3-6.5 8-6.5 0 4-3 6.5-8 6.5z" /><path d="M7 21h10" /></Svg>,
  /** Хрустальный шар. */
  orb: (p: IP) => <Svg {...p}><circle cx="12" cy="10" r="7" /><path d="M9 7.5a3.5 3.5 0 0 1 3-1.5" /><path d="M7 19h10M8.5 17l-1.5 2M15.5 17l1.5 2" /></Svg>,
  /** Лупа над звездой — критик. */
  critic: (p: IP) => <Svg {...p}><circle cx="10" cy="10" r="6.5" /><path d="M15 15l5.5 5.5" /><path d="M10 6.8l1 2.1 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z" strokeWidth={1.4} /></Svg>,
  /** Две сплошные звёздочки — фанат. */
  fan: (p: IP) => <Svg {...p}><path d="M12 20s-7-4.4-7-9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.4C19 15.6 12 20 12 20z" /><path d="M19 2.5v3M17.5 4h3M4.5 3v2M3.5 4h2" /></Svg>,
  /** Толпа — голос большинства. */
  crowd: (p: IP) => <Svg {...p}><circle cx="12" cy="7" r="3" /><path d="M6 20v-1a6 6 0 0 1 12 0v1" /><circle cx="4.5" cy="10" r="2" /><circle cx="19.5" cy="10" r="2" /><path d="M1.5 19a3.5 3.5 0 0 1 3-3.5M22.5 19a3.5 3.5 0 0 0-3-3.5" /></Svg>,
  /** Молния — бунтарь. */
  bolt: (p: IP) => <Svg {...p}><path d="M13 2L5 13h6l-1 9 8-11h-6z" /></Svg>,
  /** Бокал — ценитель. */
  glass: (p: IP) => <Svg {...p}><path d="M7 3h10l-.6 5a4.4 4.4 0 0 1-8.8 0z" /><path d="M7.4 7h9.2M12 12.5V20M8 21h8" /></Svg>,
  /** Сотня. */
  hundred: (p: IP) => <Svg {...p}><path d="M4 8l2-1.5V17" /><rect x="9" y="6.5" width="5" height="10.5" rx="2.5" /><rect x="16" y="6.5" width="5" height="10.5" rx="2.5" /><path d="M9 20h12" /></Svg>,
  /** Перо — рецензия. */
  quill: (p: IP) => <Svg {...p}><path d="M20 4c-6 0-11 4-12 11l-2 6" /><path d="M20 4c0 7-4 11-11 11" /><path d="M11 11l3-3" /></Svg>,
  /** Палитра жанров. */
  palette: (p: IP) => <Svg {...p}><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7" r="1" /><circle cx="15" cy="7.5" r="1" /></Svg>,
  /** Календарь с галочкой — без пропусков. */
  streak: (p: IP) => <Svg {...p}><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17M9 15l2 2 4-4" /></Svg>,
  /** Кубок. */
  cup: (p: IP) => <Svg {...p}><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20.5h7M9.5 17h5" /></Svg>,
  /** Сверкание. */
  spark: (p: IP) => <Svg {...p}><path d="M12 3l1.8 5.6L19.5 10l-5.7 1.6L12 17l-1.8-5.4L4.5 10l5.7-1.4z" /><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.5 1.8-.9z" strokeWidth={1.4} /></Svg>,
  /** Часы недавнего. */
  recent: (p: IP) => <Svg {...p}><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3 4v4h4M12 7.5V12l3 2" /></Svg>,
} as const;

/** Значки реакций на моменты: ключ — сохранённое эмодзи, на экране — линейный рисунок. */
const MOMENT_ICON: Record<MomentEmoji, (p: IP) => ReactNode> = {
  '😭': (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M8 9.5h2M14 9.5h2M9 16.5a4 4 0 0 1 6 0" /><path d="M8.5 11.5v4M15.5 11.5v4" strokeWidth={1.5} /></Svg>,
  '😂': (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M7.5 10l2-1.2-2-1.2M16.5 10l-2-1.2 2-1.2" /><path d="M7.5 13h9a4.5 4.5 0 0 1-9 0z" /></Svg>,
  '🔥': (p) => <Svg {...p}><path d="M12 21c-4 0-7-2.6-7-6.6 0-3.7 2.5-5.6 3.6-8.9C10 7 10.5 8.6 10.5 10c1.6-1.4 2.4-4.4 2-7 4 2.4 6.5 6.6 6.5 11.4 0 4-3 6.6-7 6.6z" /><path d="M12 18a2.4 2.4 0 0 1-2.4-2.4c0-1.6 1.4-2.4 2.4-4 1 1.6 2.4 2.4 2.4 4A2.4 2.4 0 0 1 12 18z" /></Svg>,
  '😱': (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><circle cx="9" cy="10" r="1.2" /><circle cx="15" cy="10" r="1.2" /><ellipse cx="12" cy="15.5" rx="2" ry="2.6" /></Svg>,
  '❤️': (p) => <Svg {...p} fill="currentColor"><path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z" /></Svg>,
  '🤯': (p) => <Svg {...p}><path d="M4 13a8 8 0 0 0 16 0" /><path d="M4 13h16" /><path d="M8.5 16.5h.01M15.5 16.5h.01" strokeWidth={2.6} /><path d="M12 9V3M8 9.5L5.5 5M16 9.5L18.5 5" /></Svg>,
};

export function MomentIcon({ e, size = 18 }: { e: MomentEmoji; size?: number }) {
  const C = MOMENT_ICON[e];
  return C ? <>{C({ size })}</> : null;
}

const VIEWER_ICON: Record<ViewerType, (p: IP) => ReactNode> = {
  mystery: FI.orb, fan: FI.fan, critic: FI.critic, mainstream: FI.crowd, rebel: FI.bolt, connoisseur: FI.glass,
};
export function ViewerIcon({ type, size = 22 }: { type: ViewerType; size?: number }) {
  const C = VIEWER_ICON[type] ?? FI.orb;
  return <>{C({ size })}</>;
}

const CHALLENGE_ICON: Record<string, (p: IP) => ReactNode> = {
  ep100: FI.hundred, done3: FI.finish, review1: FI.quill, genres5: FI.palette, streak7: FI.streak,
};
export function ChallengeIcon({ k, size = 22 }: { k: string; size?: number }) {
  const C = CHALLENGE_ICON[k] ?? FI.cup;
  return <>{C({ size })}</>;
}
