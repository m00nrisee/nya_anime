export type SkipKind = 'filler' | 'recap';
export interface WatchMarker { ep: number; kind: SkipKind }
export interface WatchArc { index: number; from: number; to: number }
export interface WatchMarkers {
  animeId: number;
  status: 'available' | 'partial' | 'no_markers' | 'not_cached';
  markers: WatchMarker[];
  arcs: WatchArc[];
}
const validEpisode = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1 && n <= 100000;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Только явно размеченные серии. Не извлекаем номера из свободного текста;
 * неизвестные, mixed и противоречивые метки никогда не пропускаются.
 */
export function readWatchMarkers(animeId: number, guide: unknown): WatchMarkers {
  const empty: WatchMarkers = { animeId, status: 'not_cached', markers: [], arcs: [] };
  if (!Number.isSafeInteger(animeId) || animeId < 1) return empty;
  if (!record(guide) || (guide.animeId !== undefined && guide.animeId !== animeId)) return empty;
  const limit = validEpisode(guide.total) ? guide.total : 100000;
  const known = new Map<number, SkipKind>();
  const conflict = new Set<number>();
  let uncertain = guide.incomplete === true && (!Array.isArray(guide.missing) || guide.missing.includes('fillers'));
  if (Array.isArray(guide.missing) && guide.missing.includes('fillers')) uncertain = true;
  if (Array.isArray(guide.fillers)) {
    for (const f of guide.fillers) {
      if (!record(f) || !validEpisode(f.ep) || f.ep > limit) { uncertain = true; continue; }
      if (f.kind !== 'filler' && f.kind !== 'recap') { conflict.add(f.ep); continue; }
      const earlier = known.get(f.ep);
      if (earlier && earlier !== f.kind) { conflict.add(f.ep); continue; }
      known.set(f.ep, f.kind);
    }
  }
  for (const ep of conflict) { known.delete(ep); uncertain = true; }
  const markers = Array.from(known, ([ep,kind]) => ({ep,kind})).sort((a,b) => a.ep - b.ep);
  const arcs: WatchArc[] = [];
  if (Array.isArray(guide.arcs)) guide.arcs.forEach((a,index) => {
    if (record(a) && validEpisode(a.from) && validEpisode(a.to) && a.from <= a.to && a.from <= limit)
      arcs.push({ index: index + 1, from: a.from, to: Math.min(limit,a.to) });
  });
  return { animeId, markers, arcs, status: uncertain ? 'partial' : markers.length ? 'available' : 'no_markers' };
}

export interface EpisodeStep { episode: number | null; skipped: number }
export function adjacentEpisode(count: number, current: number | null, direction: -1 | 1, markers: readonly WatchMarker[], skip: boolean): EpisodeStep {
  if (!validEpisode(count) || !validEpisode(current) || current > count || (direction !== -1 && direction !== 1))
    return { episode: null, skipped: 0 };
  const excluded = skip ? new Set(markers.filter(m => m.kind === 'filler' || m.kind === 'recap').map(m => m.ep)) : new Set<number>();
  let skipped = 0;
  for (let ep = current + direction; ep >= 1 && ep <= count; ep += direction) {
    if (!excluded.has(ep)) return { episode: ep, skipped };
    skipped++;
  }
  return { episode: null, skipped };
}

/** Автопереход только по явному выбору пользователя после подтверждённого окончания. */
export function autoAdvanceTarget(next: EpisodeStep, options: { enabled: boolean; ended: boolean; complete: boolean }): number | null {
  return options.enabled && options.ended && options.complete ? next.episode : null;
}
