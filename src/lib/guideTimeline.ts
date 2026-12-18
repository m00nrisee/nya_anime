import type { Guide } from '../../shared/types';

export interface GuideSegment {
  from: number;
  to: number;
  kind: 'arc' | 'episodes' | 'filler' | 'recap';
  arcIndex?: number;
}

/** Один диапазон на каждую непрерывную группу, включая пробелы между арками.
 * Филлеры имеют приоритет над арками, смешанные серии остаются в сюжете.
 */
export function guideTimeline(guide: Pick<Guide, 'arcs' | 'fillers' | 'total'>): GuideSegment[] {
  const total = guide.total || Math.max(0, ...guide.arcs.map(a => a.to), ...guide.fillers.map(f => f.ep));
  if (!Number.isSafeInteger(total) || total < 1 || total > 100000) return [];
  const arcs = guide.arcs.map((arc, index) => ({ ...arc, index }))
    .filter(a => Number.isInteger(a.from) && Number.isInteger(a.to) && a.from <= a.to)
    .sort((a, b) => a.from - b.from || a.index - b.index);
  const fillers = new Map<number, 'filler' | 'recap'>();
  for (const f of guide.fillers) {
    if (Number.isInteger(f.ep) && f.ep >= 1 && f.ep <= total && (f.kind === 'filler' || f.kind === 'recap'))
      fillers.set(f.ep, f.kind);
  }
  const result: GuideSegment[] = [];
  let nextArc = 0;
  for (let ep = 1; ep <= total; ep++) {
    while (nextArc < arcs.length && arcs[nextArc].to < ep) nextArc++;
    const candidate = arcs[nextArc];
    const arc = candidate && candidate.from <= ep ? candidate : undefined;
    const kind = fillers.get(ep) ?? (arc ? 'arc' : 'episodes');
    const arcIndex = kind === 'arc' ? arc?.index : undefined;
    const prev = result.at(-1);
    if (prev && prev.kind === kind && prev.arcIndex === arcIndex) prev.to = ep;
    else result.push({ from: ep, to: ep, kind, ...(arcIndex === undefined ? {} : { arcIndex }) });
  }
  return result;
}

export function episodeRange(from: number, to: number): string {
  return from === to ? `серия ${from}` : `серии ${from}–${to}`;
}
