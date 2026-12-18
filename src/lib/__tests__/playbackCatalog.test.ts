import { describe, expect, it } from 'vitest';
import { resolvePlaybackSelection, validatePlaybackCatalog } from '../../../shared/playbackCatalog';
const track = (id = 'dub-1') => ({id,label:'Тестовая озвучка',kind:'dub'});
const ep = (number: number, tracks = [track()]) => ({number,tracks});
const catalog = (episodes = [ep(1),ep(2)], animeId = 42) => ({state:'available',animeId,episodes});
describe('licensed playback catalog contract', () => {
  it('sorts actual episode numbers and preserves gaps', () => {
    const result = validatePlaybackCatalog(catalog([ep(3),ep(1)]),42,4);
    expect(result?.episodes.map(e=>e.number)).toEqual([1,3]);
  });
  it('rejects a different anime ID', () => expect(validatePlaybackCatalog(catalog(),43,4)).toBeNull());
  it('rejects future and duplicate episodes', () => {
    expect(validatePlaybackCatalog(catalog([ep(5)]),42,4)).toBeNull();
    expect(validatePlaybackCatalog(catalog([ep(1),ep(1)]),42,4)).toBeNull();
  });
  it('rejects duplicate and empty tracks', () => {
    expect(validatePlaybackCatalog(catalog([ep(1,[track(),track()])]),42,4)).toBeNull();
    expect(validatePlaybackCatalog(catalog([ep(1,[])]),42,4)).toBeNull();
  });
  it('rejects malformed IDs, labels and kinds', () => {
    expect(validatePlaybackCatalog(catalog([ep(1,[track('https://test.invalid')])]),42,4)).toBeNull();
    expect(validatePlaybackCatalog(catalog([ep(1,[{...track(),label:' '}])]),42,4)).toBeNull();
    expect(validatePlaybackCatalog(catalog([ep(1,[{...track(),kind:'unknown'}])]),42,4)).toBeNull();
  });
  it('omits provider-only fields from public catalog', () => {
    const providerTrack = {...track(), url:'hidden',secret:'hidden'};
    const unsafe = {...catalog([ep(1,[providerTrack])]), secret:'hidden'};
    expect(validatePlaybackCatalog(unsafe,42,4)).toEqual(catalog([ep(1)]));
  });
  it('does not silently replace an unavailable episode or selected translation', () => {
    const value = validatePlaybackCatalog(catalog([ep(1),ep(3)]),42,4)!;
    expect(resolvePlaybackSelection(value,2)).toBeNull();
    expect(resolvePlaybackSelection(value,3,'dub-2')).toBeNull();
  });
  it('selects default or exact translation on the requested episode', () => {
    const value = validatePlaybackCatalog(catalog([ep(1,[track(),track('dub-2')])]),42,4)!;
    expect(resolvePlaybackSelection(value,1)).toEqual({episode:1,trackId:'dub-1'});
    expect(resolvePlaybackSelection(value,1,'dub-2')).toEqual({episode:1,trackId:'dub-2'});
  });
});
