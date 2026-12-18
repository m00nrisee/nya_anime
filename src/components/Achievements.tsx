import { useId } from 'react';
import type { Achievement, AchievementId, AchievementSummary, Tier } from '../../shared/achievements';
import { GROUP_LABEL, TIER_NAME } from '../../shared/achievements';

/** Рисунок внутри значка (сетка 24×24). */
const GLYPH: Record<AchievementId, React.ReactNode> = {
  finisher: <path d="M5 12.5l4.2 4.2L19 7" />,
  episodes: <><rect x="4" y="6" width="16" height="12" rx="2" /><path d="M4 10h16M4 14h16M9 6v12M15 6v12" /></>,
  longrun: <path d="M3 19l6-10 4 6 3-4 5 8z" />,
  movies: <><path d="M4 9h16v10H4z" /><path d="M4 9l2.5-4h13L17 9M9.5 5L7 9M15 5l-2.5 4" /></>,
  genres: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="3.5" /><rect x="4" y="13" width="7" height="7" rx="3.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  classic: <path d="M7 4h10M7 20h10M8 4c0 5 8 6 8 16M16 4c0 5-8 6-8 16" />,
  critic: <path d="M12 3.8l2.5 5.2 5.6.7-4.1 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4.1-3.9 5.6-.7z" />,
  owl: <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z" />,
  streak: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.2 1.6 1 2.5 2 3 0-3 0-5.5 1-8.5z" />,
  binge: <path d="M13 3L5 14h6l-1 7 8-11h-6z" />,
  skipper: <path d="M4 6l7 6-7 6zM12 6l7 6-7 6zM20 6v12" />,
  voice: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />,
  liked: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  followers: <><circle cx="9" cy="9" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><circle cx="16.5" cy="8" r="2.5" /><path d="M15 13.2A4.6 4.6 0 0 1 21 17.5" /></>,
  curator: <path d="M6 4h12v16l-6-4-6 4z" />,
};

const TIER_COLORS: Record<Tier, [string, string, string]> = {
  0: ['#3a3446', '#2a2533', '#5d566b'],
  1: ['#f0a877', '#8a4a26', '#ffd2b0'],
  2: ['#f2f5fb', '#7e889b', '#ffffff'],
  3: ['#ffe07a', '#b36f12', '#fff2c2'],
  4: ['#ff7d92', '#7b2fd6', '#ffd6f0'],
};

/** Значок: шестигранник с градиентом ступени, рисунок и точки ступеней снизу. */
export function Badge({ a, size = 64 }: { a: Pick<Achievement, 'id' | 'tier' | 'title'>; size?: number }) {
  const uid = useId().replace(/:/g, '');
  const [c1, c2, c3] = TIER_COLORS[a.tier];
  const locked = a.tier === 0;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={`${a.title}: ${TIER_NAME[a.tier].toLowerCase()}`} className={'ach-badge' + (locked ? ' locked' : '')}>
      <defs>
        <linearGradient id={'g' + uid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c1} /><stop offset="1" stopColor={c2} /></linearGradient>
        <linearGradient id={'s' + uid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity={locked ? 0.05 : 0.45} /><stop offset="0.5" stopColor="#ffffff" stopOpacity="0" /></linearGradient>
      </defs>
      <path d="M32 3l25 14.5v29L32 61 7 46.5v-29z" fill={`url(#g${uid})`} stroke={c3} strokeOpacity={locked ? 0.25 : 0.7} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M32 9l20 11.6v23L32 55.4 12 43.6v-23z" fill="#00000030" />
      <path d="M32 3l25 14.5v14C42 27 22 27 7 31.5v-14z" fill={`url(#s${uid})`} />
      <g transform="translate(18 16) scale(1.17)" fill="none" stroke={locked ? '#7d758c' : '#fff'} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ filter: locked ? undefined : 'drop-shadow(0 1px 1px #0006)' }}>
        {GLYPH[a.id]}
      </g>
      {[0, 1, 2, 3].map((i) => <circle key={i} cx={23 + i * 6} cy="50" r="1.8" fill={i < a.tier ? '#fff' : '#ffffff30'} />)}
    </svg>
  );
}

/** Полная сетка достижений по группам, с прогрессом до следующей ступени. */
export function AchievementGrid({ s }: { s: AchievementSummary }) {
  const groups = (Object.keys(GROUP_LABEL) as (keyof typeof GROUP_LABEL)[]).map((g) => [g, s.items.filter((i) => i.group === g)] as const);
  return (
    <div className="col" style={{ gap: 22 }}>
      {groups.map(([g, items]) => (
        <section key={g} className="col" style={{ gap: 10 }}>
          <h3 className="ach-group">{GROUP_LABEL[g]}</h3>
          <div className="ach-grid">
            {items.map((a) => {
              const pct = a.next ? Math.min(100, Math.round(((a.value - a.prev) / (a.next - a.prev)) * 100)) : 100;
              return (
                <div key={a.id} className={'ach-card t' + a.tier}>
                  <Badge a={a} size={58} />
                  <div className="col" style={{ gap: 4, minWidth: 0 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <b style={{ fontSize: 15 }}>{a.title}</b>
                      <span className={'ach-tier t' + a.tier}>{TIER_NAME[a.tier]}</span>
                    </div>
                    <span className="muted" style={{ fontSize: 13 }}>{a.next ? a.goal : 'Максимальная ступень'}</span>
                    {a.next ? (
                      <div className="row" style={{ gap: 8 }}>
                        <span className="ach-bar"><i style={{ width: pct + '%' }} /></span>
                        <span className="faint" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{a.value.toLocaleString('ru-RU')} / {a.next.toLocaleString('ru-RU')}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Витрина: лучшие открытые значки в строку. */
export function BadgeShelf({ s, max = 8, size = 44 }: { s: AchievementSummary; max?: number; size?: number }) {
  const top = s.items.filter((i) => i.tier > 0).sort((a, b) => b.tier - a.tier).slice(0, max);
  if (!top.length) return null;
  return (
    <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
      {top.map((a) => <span key={a.id} title={`${a.title} · ${TIER_NAME[a.tier]}`}><Badge a={a} size={size} /></span>)}
    </div>
  );
}
