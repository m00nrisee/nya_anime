import { describe, expect, it, vi } from 'vitest';
import { parseNarutoFillers, fallbackFillers } from './fillerlists';

const fixture = () => ({
  show: 'naruto', episodeCount: 220,
  episodes: Array.from({length: 220}, (_, i) => ({ n: i+1, type: i === 25 ? 'filler' : i === 219 ? 'mixed' : 'canon' })),
});
describe('FillerLists fallback', () => {
  it('selects only full filler episodes', () => {
    expect(parseNarutoFillers(fixture())).toEqual([{ep:26,kind:'filler'}]);
  });
  it('rejects missing episode', () => {
    const d = fixture(); d.episodes.pop();
    expect(parseNarutoFillers(d)).toBeNull();
  });
  it('rejects duplicated episode', () => {
    const d = fixture(); d.episodes[0].n = 2;
    expect(parseNarutoFillers(d)).toBeNull();
  });
  it('rejects unknown classification', () => {
    const d = fixture(); d.episodes[0].type = 'unknown';
    expect(parseNarutoFillers(d)).toBeNull();
  });
  it('rejects other series', () => {
    expect(parseNarutoFillers({...fixture(),show:'naruto-shippuden'})).toBeNull();
  });
  it('does not fetch for unmatched identity or total', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch',fetcher);
    try {
      expect(await fallbackFillers(111,1735,220)).toBeNull();
      expect(await fallbackFillers(111,20,500)).toBeNull();
      expect(await fallbackFillers(112,20,220)).toBeNull();
      expect(fetcher).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });
  it('uses validated data on successful fetch', async () => {
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify(fixture()))));
    try { expect(await fallbackFillers(111,20,220)).toEqual([{ep:26,kind:'filler'}]); }
    finally { vi.unstubAllGlobals(); }
  });
  it('returns null if fetch fails', async () => {
    vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('timeout')));
    try { expect(await fallbackFillers(111,20,220)).toBeNull(); }
    finally { vi.unstubAllGlobals(); }
  });
});
