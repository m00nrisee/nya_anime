import { describe, expect, it } from 'vitest';
import { airedEpisodes, chooseEpisode, episodeWindow, countCreditedEpisodes } from '../watchPreview';

describe('local watch preview', () => {
  const anime = (count: number, aired: number, statusAlias = 'ongoing', kindAlias = 'tv') =>
    ({ episodes: { count, aired, next: null, prev: null }, statusAlias, kindAlias });
  it('offers only aired episodes', () => expect(airedEpisodes(anime(24,7))).toBe(7));
  it('does not expose future announced episodes', () => expect(airedEpisodes(anime(24,0,'announcement'))).toBe(0));
  it('uses released total if aired is absent', () => expect(airedEpisodes(anime(220,0,'released'))).toBe(220));
  it('resolves released movies to one episode', () => expect(airedEpisodes(anime(0,0,'released','movie'))).toBe(1));
  it('prefers an explicit valid episode', () => expect(chooseEpisode(12,5,[],'2')).toBe(2));
  it('resumes a partially watched available episode', () => expect(chooseEpisode(12,5,[{episode:8,pos:100,dur:1200,updatedAt:2}])).toBe(8));
  it('ignores invalid or completed progress', () => expect(chooseEpisode(12,5,[{episode:13,pos:100,dur:1200,updatedAt:2},{episode:6,pos:1199,dur:1200,updatedAt:3}],'99')).toBe(6));
  it('never advances past the available limit', () => expect(chooseEpisode(12,12,[])).toBe(12));
  it('returns no episode for an unreleased title', () => expect(chooseEpisode(0,0,[])).toBeNull());
  it('counts saved out-of-order episodes without doubling contiguous progress', () => {
    expect(countCreditedEpisodes(12,5,[1,5,6,6,9,13,-1,NaN])).toBe(7);
    expect(countCreditedEpisodes(12,12,[1,7,12])).toBe(12);
  });
  it('paginates long series without duplicating boundaries', () => expect(episodeWindow(220,121)).toEqual({start:121,end:180}));
  it('handles the last page and empty list', () => {
    expect(episodeWindow(220,220)).toEqual({start:181,end:220});
    expect(episodeWindow(0,null)).toEqual({start:0,end:0});
  });
});
