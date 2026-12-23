import type { Guide } from '../../shared/types';
import { episodeRange, guideTimeline } from '../lib/guideTimeline';

/** Пропорциональные непрерывные диапазоны; отдельно цвет и прогресс просмотра. */
export function ArcBar({ guide, episode, height = 10 }: { guide: Pick<Guide, 'arcs' | 'fillers' | 'total'>; episode: number; height?: number }) {
  const segments = guideTimeline(guide);
  if (!segments.length) return null;
  return (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', height, borderRadius: height / 2, overflow: 'hidden' }} aria-hidden="true">
      {segments.map((s) => {
        const len = s.to - s.from + 1;
        const done = Math.max(0, Math.min(len, episode - s.from + 1));
        const skip = s.kind === 'filler' || s.kind === 'recap';
        return (
          <div key={s.from} title={`${skip ? s.kind === 'recap' ? 'Пересказ' : 'Филлеры' : 'Серии'} · ${episodeRange(s.from, s.to)}`} style={{ flex: len, minWidth: 0, position: 'relative', background: skip ? '#e8b64a55' : 'rgb(var(--ink) / 14%)' }}>
            <div style={{ position: 'absolute', inset: 0, width: `${done / len * 100}%`, background: skip ? 'var(--yellow)' : 'var(--accent)' }} />
            <div style={{ position: 'absolute', inset: 0, boxShadow: 'inset -2px 0 var(--bg)', pointerEvents: 'none' }} />
          </div>
        );
      })}
    </div>
  );
}

/** Подпись под полосой: текущая арка и сколько до её конца. */
export function arcLine(guide: Pick<Guide, 'arcs'> | null, episode: number, hideName = false) {
  if (!guide?.arcs.length) return null;
  const a = guide.arcs.find((x) => episode + 1 >= x.from && episode + 1 <= x.to);
  if (!a) return null;
  const left = a.to - episode;
  return `${hideName ? 'Текущая арка' : 'Арка «'+a.name+'»'} · до её конца ${left} ${left % 10 === 1 && left % 100 !== 11 ? 'серия' : left % 10 >= 2 && left % 10 <= 4 && (left % 100 < 10 || left % 100 >= 20) ? 'серии' : 'серий'}`;
}
