import { describe, expect, it } from 'vitest';
import { adjacentEpisode, autoAdvanceTarget, readWatchMarkers } from '../../../shared/watchNavigation';
import type { WatchMarker } from '../../../shared/watchNavigation';
const known: WatchMarker[] = [{ep:3,kind:'filler'},{ep:4,kind:'recap'},{ep:5,kind:'filler'}];
describe('watch markers and navigation', () => {
  it('reads only explicit labels and spoiler-free arc numbers', () => {
    expect(readWatchMarkers(111,{ animeId:111,total:10,fillers:known,arcs:[{name:'Spoiler',from:1,to:9}] })).toEqual({
      animeId:111,status:'available',markers:known,arcs:[{index:1,from:1,to:9}]
    });
  });
  it('reports missing cached data and mismatched anime IDs', () => {
    expect(readWatchMarkers(111,undefined).status).toBe('not_cached');
    expect(readWatchMarkers(111,{animeId:999,fillers:known}).markers).toEqual([]);
  });
  it('does not assume an empty list is a verified filler-free series', () => {
    expect(readWatchMarkers(111,{fillers:[]}).status).toBe('no_markers');
  });
  it('keeps known labels while reporting incomplete information', () => {
    expect(readWatchMarkers(111,{incomplete:true,missing:['fillers'],fillers:known})).toEqual({
      animeId:111,status:'partial',markers:known,arcs:[]
    });
  });
  it('drops conflicting, mixed and out-of-range annotations', () => {
    const result = readWatchMarkers(111,{total:6,fillers:[...known,{ep:3,kind:'mixed'},{ep:4,kind:'filler'},{ep:7,kind:'filler'},{ep:0,kind:'filler'}]});
    expect(result.markers).toEqual([{ep:5,kind:'filler'}]);
    expect(result.status).toBe('partial');
  });
  it('does not infer skips from guide notes', () => expect(readWatchMarkers(111,{notes:['Филлеры 3–5']}).markers).toEqual([]));
  it('navigates normally by default', () => expect(adjacentEpisode(10,2,1,known,false)).toEqual({episode:3,skipped:0}));
  it('skips consecutive known fillers and recaps forward', () => expect(adjacentEpisode(10,2,1,known,true)).toEqual({episode:6,skipped:3}));
  it('skips the same range backward', () => expect(adjacentEpisode(10,6,-1,known,true)).toEqual({episode:2,skipped:3}));
  it('stops at the last aired episode rather than wrapping', () => expect(adjacentEpisode(5,2,1,known,true)).toEqual({episode:null,skipped:3}));
  it('does not skip unknown episodes with incomplete data', () => expect(adjacentEpisode(10,6,1,known,true)).toEqual({episode:7,skipped:0}));
  it('handles invalid current positions and first/last boundaries', () => {
    expect(adjacentEpisode(0,null,1,known,true).episode).toBeNull();
    expect(adjacentEpisode(10,1,-1,known,true).episode).toBeNull();
    expect(adjacentEpisode(10,10,1,known,true).episode).toBeNull();
  });
  it('auto advances only after completed playback and opt-in', () => {
    const next={episode:6,skipped:3};
    expect(autoAdvanceTarget(next,{enabled:true,ended:true,complete:true})).toBe(6);
    expect(autoAdvanceTarget(next,{enabled:false,ended:true,complete:true})).toBeNull();
    expect(autoAdvanceTarget(next,{enabled:true,ended:true,complete:false})).toBeNull();
    expect(autoAdvanceTarget(next,{enabled:true,ended:false,complete:true})).toBeNull();
  });
  it('never auto advances beyond the last available episode', () =>
    expect(autoAdvanceTarget({episode:null,skipped:2},{enabled:true,ended:true,complete:true})).toBeNull());
});
