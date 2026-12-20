// Рисунок значков достижений: несколько стилей. У каждого стиля обычные и секретные значки различаются формой и палитрой.
import { useId } from 'react';
import type { SecretId } from '../../shared/fun';

export type BadgeStyle = 'medal' | 'crest' | 'tile' | 'order';
export const BADGE_STYLES: { id: BadgeStyle; title: string }[] = [
  { id: 'medal', title: 'Медаль' },
  { id: 'crest', title: 'Герб' },
  { id: 'tile', title: 'Плитка' },
  { id: 'order', title: 'Орден' },
];
/** Стиль по умолчанию для всего сайта. */
export const BADGE_STYLE: BadgeStyle = 'order';
/** Ступеней у достижения (без «не открыто»). */
const TIERS = 5;
const N = Array.from({ length: TIERS }, (_, i) => i);

/** Палитры ступеней: светлый, тёмный, блик. 0 — не открыто. */
export const TIER_COLORS: [string, string, string][] = [
  ['#4a4356', '#2a2533', '#6d6680'],
  ['#f3b085', '#8a4a26', '#ffe0c8'],
  ['#f4f7fc', '#7e889b', '#ffffff'],
  ['#ffe07a', '#b36f12', '#fff4c8'],
  ['#9ad6ff', '#3b3fd8', '#e6f4ff'],
  ['#ff86a0', '#7b2fd6', '#ffe0f3'],
];
const SECRET = { c1: '#3a2160', c2: '#120c1f', rim: ['#ff7de9', '#7dd3ff', '#b9ff8a', '#ffd36b'] };

/** Рисунки секретных достижений (сетка 24×24). */
export const SECRET_GLYPH: Record<SecretId, React.ReactNode> = {
  midnight: <><circle cx="12" cy="13" r="7.5" /><path d="M12 13V8.2M12 13l1.6-4.4" /><path d="M19.5 3.5a2.6 2.6 0 1 0 1.6 4.4 3 3 0 0 1-1.6-4.4z" /></>,
  studio_fan: <path d="M3.5 6.5h17M5.5 9.5h13M7.5 6.5V20M16.5 6.5V20M5 6.5L3.5 4M19 6.5L20.5 4" />,
  phoenix: <path d="M12 20c-4-1.5-6-4.5-6-8 2 1 3 1 4 .5C8.5 9.5 9 6 12 3.5c3 2.5 3.5 6 2 9 1 .5 2 .5 4-.5 0 3.5-2 6.5-6 8z" />,
  oracle: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  capsule: <path d="M7 3.5h10M7 20.5h10M8 3.5c0 5 8 5.5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5.5-8 8.5" />,
  racer: <path d="M5 21V4M5 4.5c4-2 7 2 11 0v8c-4 2-7-2-11 0" />,
  antique: <path d="M9 3.5h6M10 3.5v3C6.5 8 5.5 11 6 14.5c.5 3.5 3 6 6 6s5.5-2.5 6-6c.5-3.5-.5-6.5-4-8v-3M7 12h10" />,
  harsh: <path d="M3 16c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M3 20c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M12 13V3.5M8.5 7L12 3.5 15.5 7" />,
  poet: <path d="M19.5 4C13 4.5 7.5 9 6 17.5M19.5 4c.5 6-4 11.5-11 12.5M5 20.5L9 15" />,
};
const QUESTION = <><path d="M9 9a3 3 0 1 1 4.2 2.8c-.8.4-1.2 1-1.2 1.9V15" /><circle cx="12" cy="18.5" r=".6" fill="currentColor" /></>;

/** Звезда/зубчатый круг: n лучей с радиусами r1 и r2 вокруг (cx, cy). */
function star(n: number, r1: number, r2: number, cx = 32, cy = 32, rot = -90) {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (180 / n) * i) * Math.PI) / 180, r = i % 2 ? r2 : r1;
    pts.push((cx + Math.cos(a) * r).toFixed(2) + ',' + (cy + Math.sin(a) * r).toFixed(2));
  }
  return pts.join(' ');
}
const at = (cx: number, cy: number, s: number) => `translate(${cx - 12 * s} ${cy - 12 * s}) scale(${s})`;

export function BadgeArt({ glyph, tier, label, size = 64, style = BADGE_STYLE, secret = false }: {
  glyph: React.ReactNode; tier: number; label: string; size?: number; style?: BadgeStyle; secret?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const locked = tier === 0;
  const [c1, c2, c3] = secret ? [SECRET.c1, SECRET.c2, '#e9d9ff'] : TIER_COLORS[Math.max(0, Math.min(TIERS, tier))];
  const fill = `url(#f${uid})`, rim = secret && !locked ? `url(#r${uid})` : c3, ink = locked ? '#8f879e' : '#fff';
  const legend = !secret && tier === TIERS;
  const g = (cx: number, cy: number, s: number) => (
    <g transform={at(cx, cy, s)} fill="none" stroke={ink} strokeWidth={1.9 / s * 1.1} strokeLinecap="round" strokeLinejoin="round" style={{ filter: locked ? undefined : 'drop-shadow(0 1px 1.2px #0007)', color: ink }}>
      {secret && locked ? QUESTION : glyph}
    </g>
  );
  const pips = (xs: number[], y: number, r = 1.6) => xs.map((x, i) => <circle key={i} cx={x} cy={y} r={r} fill={i < tier ? '#fff' : '#ffffff33'} />);
  const defs = (
    <defs>
      <linearGradient id={'f' + uid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c1} /><stop offset="1" stopColor={c2} /></linearGradient>
      <radialGradient id={'d' + uid} cx="0.5" cy="0.35" r="0.7"><stop offset="0" stopColor="#ffffff" stopOpacity={locked ? 0.04 : 0.28} /><stop offset="1" stopColor="#000000" stopOpacity="0.25" /></radialGradient>
      <linearGradient id={'r' + uid} x1="0" y1="0" x2="1" y2="1">{SECRET.rim.map((c, i) => <stop key={c} offset={i / (SECRET.rim.length - 1)} stopColor={c} />)}</linearGradient>
    </defs>
  );
  const dash = secret && locked ? '3 3' : undefined;
  let body: React.ReactNode;
  if (style === 'medal') {
    body = secret ? (
      <>
        <polygon points={star(12, 30, 21)} fill={fill} stroke={rim} strokeWidth="1.2" strokeDasharray={dash} strokeLinejoin="round" />
        <circle cx="32" cy="32" r="18" fill={`url(#d${uid})`} stroke={rim} strokeWidth="1.5" strokeDasharray={dash} />
        {g(32, 32, 1.05)}
      </>
    ) : (
      <>
        <path d="M21 40L14 62l7-4 5 5 6-20z" fill={c2} opacity={locked ? 0.5 : 1} />
        <path d="M43 40l7 22-7-4-5 5-6-20z" fill={c2} opacity={locked ? 0.5 : 0.85} />
        <polygon points={star(28, 26, 24.2, 32, 28)} fill={fill} stroke={c3} strokeOpacity="0.6" strokeWidth="0.8" />
        <circle cx="32" cy="28" r="19" fill={`url(#d${uid})`} stroke={c3} strokeOpacity="0.55" strokeWidth="1.2" />
        <circle cx="32" cy="28" r="15.5" fill="none" stroke="#ffffff" strokeOpacity={locked ? 0.06 : 0.18} strokeWidth="0.8" strokeDasharray="1.5 2" />
        {g(32, 27, 1.05)}
        {pips([26, 29, 32, 35, 38], 41.5, 1.3)}
      </>
    );
  } else if (style === 'crest') {
    body = secret ? (
      <>
        <path d="M32 2l26 30-26 30L6 32z" fill={fill} stroke={rim} strokeWidth="1.6" strokeDasharray={dash} strokeLinejoin="round" />
        <path d="M32 10l19 22-19 22-19-22z" fill={`url(#d${uid})`} />
        {g(32, 32, 1.05)}
      </>
    ) : (
      <>
        <path d="M32 3l23 7v19c0 16-10 25-23 31C19 54 9 45 9 29V10z" fill={fill} stroke={c3} strokeOpacity="0.65" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M32 8l18 5.5v15.5c0 13-8 20.5-18 25.5-10-5-18-12.5-18-25.5V13.5z" fill={`url(#d${uid})`} />
        <path d="M32 8v46" stroke="#ffffff" strokeOpacity={locked ? 0.04 : 0.12} />
        {g(32, 26, 1.1)}
        <path d="M5 42h54l-4 4.5 4 4.5H5l4-4.5z" fill={c2} stroke={c3} strokeOpacity="0.4" strokeWidth="0.8" />
        {pips([24, 28, 32, 36, 40], 46.5, 1.4)}
      </>
    );
  } else if (style === 'tile') {
    body = secret ? (
      <>
        <path d="M20 5h24l15 15v24L44 59H20L5 44V20z" fill={fill} stroke={rim} strokeWidth="1.6" strokeDasharray={dash} strokeLinejoin="round" />
        <path d="M22.5 11h19L53 22.5v19L41.5 53h-19L11 41.5v-19z" fill={`url(#d${uid})`} />
        {g(32, 32, 1.3)}
      </>
    ) : (
      <>
        <rect x="5" y="5" width="54" height="54" rx="16" fill={fill} stroke={c3} strokeOpacity="0.5" strokeWidth="1" />
        <rect x="5" y="5" width="54" height="54" rx="16" fill={`url(#d${uid})`} />
        <path d="M9 22C9 13 13 9 22 9h20c9 0 13 4 13 13-8-4-15-5-23-5s-15 1-23 5z" fill="#ffffff" opacity={locked ? 0.03 : 0.16} />
        {g(32, 29, 1.4)}
        {N.map((i) => <rect key={i} x={18 + i * 6} y="48" width="4.5" height="3" rx="1.5" fill={i < tier ? '#fff' : '#ffffff30'} />)}
      </>
    );
  } else {
    body = secret ? (
      <>
        <polygon points="32,3 57,47 7,47" fill={fill} stroke={rim} strokeWidth="1.3" strokeDasharray={dash} strokeLinejoin="round" />
        <polygon points="32,61 57,17 7,17" fill={fill} stroke={rim} strokeWidth="1.3" strokeDasharray={dash} strokeLinejoin="round" opacity="0.9" />
        <circle cx="32" cy="32" r="14" fill={`url(#d${uid})`} stroke={rim} strokeWidth="1.2" strokeDasharray={dash} />
        {g(32, 32, 0.95)}
      </>
    ) : (
      <>
        <polygon points={star(8, 30, 17)} fill={fill} stroke={c3} strokeOpacity="0.55" strokeWidth="0.9" strokeLinejoin="round" />
        <polygon points={star(8, 23, 16, 32, 32, -67.5)} fill={c2} opacity="0.85" />
        <circle cx="32" cy="32" r="14.5" fill={fill} stroke={c3} strokeWidth="1.5" />
        <circle cx="32" cy="32" r="14.5" fill={`url(#d${uid})`} />
        {g(32, 32, 0.95)}
        {N.map((i) => { const a = ((-180 + 45 * i) * Math.PI) / 180; return <circle key={i} cx={32 + Math.cos(a) * 26} cy={32 + Math.sin(a) * 26} r="1.7" fill={i < tier ? '#fff' : '#ffffff33'} />; })}
      </>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label} className={'ach-badge' + (locked ? ' locked' : '') + (secret ? ' is-secret' : '') + (legend ? ' legend' : '')}>
      {defs}
      {body}
      {legend ? <g fill="#fff" className="ach-twinkle"><path d="M54 6l1.2 3.3 3.3 1.2-3.3 1.2L54 15l-1.2-3.3-3.3-1.2 3.3-1.2z" /><path d="M9 6.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></g> : null}
      {secret && !locked ? <g fill="#fff" className="ach-twinkle"><path d="M52 8l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" /><path d="M11 50l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" /></g> : null}
    </svg>
  );
}
