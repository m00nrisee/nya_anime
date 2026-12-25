import { describe, expect, it } from 'vitest';
import { creditRetryDelay, airedEpisodes, chooseEpisode, episodeWindow, countCreditedEpisodes, selectPreviewTrack, mergeEpisodeMarks, newerEpisodeMark, acknowledgeEpisodeMark, nextEpisodeMarkWrite } from '../watchPreview';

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

describe('automatic source selection',()=>{
 const catalog={state:'available' as const,animeId:111,episodes:[{number:1,tracks:[{id:'7',label:'A',kind:'dub' as const},{id:'8',label:'B',kind:'dub' as const}]},{number:3,tracks:[{id:'9',label:'C',kind:'sub' as const}]}]};
 it('opens saved translation or first available one on the exact episode',()=>{
  expect(selectPreviewTrack(catalog,1,'8')).toBe('8');
  expect(selectPreviewTrack(catalog,1)).toBe('7');
  expect(selectPreviewTrack(catalog,3,'8')).toBe('9');
 });
 it('does not open a different episode or disabled provider',()=>{
  expect(selectPreviewTrack(catalog,2,'8')).toBeNull();
  expect(selectPreviewTrack({state:'disabled',reason:'provider_not_configured'},1)).toBeNull();
 });
});


describe('manual watch status',()=>{
 it('keeps local true and false edits when account history arrives late',()=>{
  expect(mergeEpisodeMarks([[1,true],[2,false],[3,true]],{1:false,2:true,4:true},new Set([1,2,3,4]))).toEqual({1:false,2:true,4:true});
 });
 it('keeps untouched account marks',()=>expect(mergeEpisodeMarks([[1,true],[2,false]],{2:true},new Set([2]))).toEqual({1:true,2:true}));
 it('reapplies an explicit later mark after a delayed automatic credit',()=>{
  const change={value:false,revision:3};
  expect(newerEpisodeMark(change,2)).toEqual(change);
  expect(newerEpisodeMark(change,3)).toBeUndefined();
  expect(newerEpisodeMark(change,4)).toBeUndefined();
 });
 it('does not discard a newer click when an old write succeeds',()=>{
  const pending={1:{value:false,revision:2},2:{value:true,revision:3}};
  expect(acknowledgeEpisodeMark(pending,1,1)).toBe(pending);
  expect(acknowledgeEpisodeMark(pending,1,2)).toEqual({2:{value:true,revision:3}});
 });
});

it('selects a fresh manual click independently of automatic progress and respects an active request',()=>{
 const pending={1:{value:true,revision:1},3:{value:false,revision:2}};
 expect(nextEpisodeMarkWrite(pending,true,false,false)).toEqual([3,pending[3]]);
 expect(nextEpisodeMarkWrite(pending,true,false,true)).toBeNull();
 expect(nextEpisodeMarkWrite(pending,true,true,false)).toBeNull();
 expect(nextEpisodeMarkWrite(pending,false,false,false)).toBeNull();
});

it('сорванный зачёт серии повторяется, а отклонённый не держит очередь',()=>{
 expect([0,1,2,3,9].map(n=>creditRetryDelay(503,n))).toEqual([3000,10000,30000,60000,60000]);
 expect(creditRetryDelay(null,0)).toBe(3000);
 expect(creditRetryDelay(409,0)).toBe(3000);
 expect(creditRetryDelay(400,0)).toBeNull();
});
