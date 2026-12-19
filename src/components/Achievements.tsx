import { useId, useState } from 'react';
import type { Achievement, AchievementId, AchievementSummary, Tier } from '../../shared/achievements';
import { ACHIEVEMENTS, GROUP_LABEL, TIER_NAME } from '../../shared/achievements';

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
  shorts: <><circle cx="12" cy="13.5" r="7" /><path d="M12 13.5V10M10 3h4M18.5 6.5l1.2-1.2" /></>,
  ongoing: <><circle cx="12" cy="12" r="2.4" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" /></>,
  planner: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M9 14.5l2 2 4-4" /></>,
  formats: <path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8zM3.5 12.5l8.5 4.5 8.5-4.5M3.5 16.5l8.5 4.5 8.5-4.5" />,
  decades: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2M4 12h1.5M18.5 12H20M12 3.5V5" /></>,
  season: <path d="M12 3l2 5.6 6 .4-4.6 3.8 1.5 5.8L12 15.4 7.1 18.6l1.5-5.8L4 9l6-.4z M12 3v0" />,
  early: <><path d="M4 18h16M7 18a5 5 0 0 1 10 0" /><path d="M12 5v3M5.6 9.6l1.8 1.4M18.4 9.6l-1.8 1.4M3 14h2M19 14h2" /></>,
  weekend: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /><path d="M13.5 13.5h3v3h-3z" /></>,
  loyal: <path d="M7 12c0-2.2 1.6-4 3.6-4 3.2 0 4.6 8 7.8 8 2 0 3.6-1.8 3.6-4s-1.6-4-3.6-4c-3.2 0-4.6 8-7.8 8C8.6 16 7 14.2 7 12zM2 12c0 2.2 1.6 4 3.6 4" />,
  hours: <><circle cx="12" cy="13" r="7.5" /><path d="M12 9v4.2l2.8 1.8M9.5 3h5" /></>,
  favorites: <><path d="M12 19.5s-6.5-4-6.5-9.2a3.7 3.7 0 0 1 6.5-2.4 3.7 3.7 0 0 1 6.5 2.4c0 5.2-6.5 9.2-6.5 9.2z" /><path d="M9.5 11l1.8 1.8 3.2-3.3" /></>,
  veteran: <><path d="M12 3l7 3v5.5c0 4.2-3 7.4-7 8.5-4-1.1-7-4.3-7-8.5V6z" /><path d="M8.5 11.5l2.5 2.5 4.5-4.5" /></>,
  author: <><path d="M5 19h4L19.5 8.5l-4-4L5 15z" /><path d="M13.5 6.5l4 4M4 21h16" /></>,
  mentor: <><path d="M3.5 5h11a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H8l-3 3v-3H3.5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" /><path d="M18 9h2.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H20v3l-3-3h-5" /></>,
};

const TIER_COLORS: Record<Tier, [string, string, string]> = {
  0: ['#3a3446', '#2a2533', '#5d566b'],
  1: ['#f0a877', '#8a4a26', '#ffd2b0'],
  2: ['#f2f5fb', '#7e889b', '#ffffff'],
  3: ['#ffe07a', '#b36f12', '#fff2c2'],
  4: ['#7ff0e0', '#16807a', '#d2fff8'],
  5: ['#8fd0ff', '#3b3fd8', '#e0f1ff'],
  6: ['#ff7d92', '#7b2fd6', '#ffd6f0'],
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
      {[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={19.5 + i * 5} cy="50.5" r="1.6" fill={i < a.tier ? '#fff' : '#ffffff30'} />)}
      {a.tier === 6 ? <path d="M32 3l25 14.5v29L32 61 7 46.5v-29z" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="0.8" className="ach-shine" /> : null}
    </svg>
  );
}

type Filter = 'all' | 'open' | 'progress' | 'locked';
const FILTERS: [Filter, string][] = [['all', 'Все'], ['open', 'Открытые'], ['progress', 'Ближе всего'], ['locked', 'Закрытые']];
const TIER_DOT = ['', '#f0a877', '#e6ecf5', '#ffd86b', '#5fe3d0', '#7fb8ff', '#ff7d92'];

/** Карточка уровня: кольцо прогресса, звание, опыт и счётчики ступеней. */
export function LevelCard({ s, compact }: { s: AchievementSummary; compact?: boolean }) {
  const { level, title, xp, from, to } = s.level;
  const pct = Math.max(0, Math.min(1, (xp - from) / Math.max(1, to - from)));
  const R = 34, C = 2 * Math.PI * R;
  return (
    <div className={'lvl-card' + (compact ? ' compact' : '')}>
      <div className="lvl-ring" aria-label={`Уровень ${level}`}>
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <defs><linearGradient id="lvlg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff8a98" /><stop offset="1" stopColor="#9c73ff" /></linearGradient></defs>
          <circle cx="40" cy="40" r={R} className="lvl-track" />
          <circle cx="40" cy="40" r={R} className="lvl-bar" stroke="url(#lvlg)" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} />
        </svg>
        <span><small>ур.</small>{level}</span>
      </div>
      <div className="col" style={{ gap: 6, minWidth: 0, flex: 1 }}>
        <span className="lvl-title">{title}</span>
        <span className="lvl-xp">{xp.toLocaleString('ru-RU')} / {to.toLocaleString('ru-RU')} опыта · до уровня {level + 1} — {(to - xp).toLocaleString('ru-RU')}</span>
        {!compact ? (
          <div className="lvl-tiers">
            {([1, 2, 3, 4, 5, 6] as Tier[]).map((t) => <span key={t} title={TIER_NAME[t]}><i style={{ background: TIER_DOT[t] }} />{s.tiers[t - 1]}<em>{TIER_NAME[t].toLowerCase()}</em></span>)}
            <span className="faint">{s.unlocked} из {s.items.length} открыто</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Полная сетка достижений по группам, с фильтром, прогрессом и шкалой ступеней. */
export function AchievementGrid({ s }: { s: AchievementSummary }) {
  const [f, setF] = useState<Filter>('all');
  const ratio = (a: Achievement) => (a.next ? (a.value - a.prev) / (a.next - a.prev) : 1);
  const pass = (a: Achievement) => f === 'all' || (f === 'open' && a.tier > 0) || (f === 'locked' && a.tier === 0) || (f === 'progress' && a.next !== null && a.value > a.prev);
  const groups = (Object.keys(GROUP_LABEL) as (keyof typeof GROUP_LABEL)[])
    .map((g) => [g, s.items.filter((i) => i.group === g && pass(i)).sort((a, b) => (f === 'progress' ? ratio(b) - ratio(a) : 0))] as const)
    .filter(([, items]) => items.length);
  return (
    <div className="col" style={{ gap: 22 }}>
      <LevelCard s={s} />
      <div className="seg" role="radiogroup" aria-label="Какие достижения показать" style={{ alignSelf: 'flex-start' }}>
        {FILTERS.map(([k, l]) => <button key={k} role="radio" aria-checked={f === k} onClick={() => setF(k)}>{l}</button>)}
      </div>
      {!groups.length ? <div className="empty">Здесь пока пусто</div> : null}
      {groups.map(([g, items]) => (
        <section key={g} className="col" style={{ gap: 10 }}>
          <h3 className="ach-group">{GROUP_LABEL[g]} <span>{items.filter((i) => i.tier > 0).length}/{items.length}</span></h3>
          <div className="ach-grid">
            {items.map((a) => {
              const pct = a.next ? Math.min(100, Math.round(ratio(a) * 100)) : 100;
              const steps = ACHIEVEMENTS.find((d) => d.id === a.id)?.steps ?? [];
              return (
                <div key={a.id} className={'ach-card t' + a.tier}>
                  <Badge a={a} size={60} />
                  <div className="col" style={{ gap: 5, minWidth: 0, flex: 1 }}>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <b style={{ fontSize: 15 }}>{a.title}</b>
                      <span className={'ach-tier t' + a.tier}>{TIER_NAME[a.tier]}</span>
                    </div>
                    <span className="muted" style={{ fontSize: 13, lineHeight: 1.4 }}>{a.next ? a.goal : 'Взята высшая ступень'}</span>
                    {a.next ? (
                      <div className="row" style={{ gap: 8 }}>
                        <span className="ach-bar"><i style={{ width: pct + '%' }} /></span>
                        <span className="faint" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{a.value.toLocaleString('ru-RU')} / {a.next.toLocaleString('ru-RU')}</span>
                      </div>
                    ) : null}
                    <div className="ach-steps" aria-label="Ступени">
                      {steps.map((n, i) => <span key={i} className={a.tier > i ? 'on' : ''} title={`${TIER_NAME[(i + 1) as Tier]}: ${n.toLocaleString('ru-RU')}`}><i style={{ background: a.tier > i ? TIER_DOT[i + 1] : undefined }} />{n.toLocaleString('ru-RU')}</span>)}
                    </div>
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
