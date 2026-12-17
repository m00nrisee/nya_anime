// FillerLists and its upstream sources, CC BY-SA 4.0.
// https://fillerlists.com/data ; https://creativecommons.org/licenses/by-sa/4.0/
import type { Guide } from '../../shared/types';

export const FILLER_CREDIT = 'Филлеры: FillerLists и его источники (https://fillerlists.com/data), CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Данные преобразованы: только полные филлеры.';

export function parseNarutoFillers(data: unknown): Guide['fillers'] | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.show !== 'naruto' || d.episodeCount !== 220 || !Array.isArray(d.episodes) || d.episodes.length !== 220) return null;
  const ids = new Set<number>();
  const fillers: Guide['fillers'] = [];
  for (const e of d.episodes) {
    if (!e || !Number.isInteger(e.n) || e.n < 1 || e.n > 220 || ids.has(e.n) ||
        !['canon', 'mixed', 'anime-canon', 'filler'].includes(e.type)) return null;
    ids.add(e.n);
    if (e.type === 'filler') fillers.push({ ep: e.n, kind: 'filler' });
  }
  return fillers.sort((a,b) => a.ep-b.ep);
}

export async function fallbackFillers(animeId: number, malId: number | null | undefined, total: number): Promise<Guide['fillers'] | null> {
  // Explicit mapping of the original series only, never a title substring.
  if (animeId !== 111 || (malId != null && malId !== 20) || total !== 220) return null;
  try {
    const res = await fetch('https://fillerlists.com/data/naruto.json', {
      headers: { accept: 'application/json', 'user-agent': 'NyaAnime/1.0 (+https://nyani.uk)' },
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? parseNarutoFillers(await res.json()) : null;
  } catch { return null; }
}
