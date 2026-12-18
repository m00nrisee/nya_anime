import { describe, expect, it } from 'vitest';
import { guideTimeline, episodeRange } from '../guideTimeline';
import type { Guide } from '../../../shared/types';

const build = (total: number, arcs: Guide['arcs'], fillers: Guide['fillers']) => guideTimeline({ total, arcs, fillers });
describe('guide timeline', () => {
  it('splits an arc around a contiguous filler block, without duplicate episodes', () => {
    expect(build(10, [{name:'A',from:1,to:10}], [4,5,6].map(ep => ({ep,kind:'filler'})))).toEqual([
      {from:1,to:3,kind:'arc',arcIndex:0}, {from:4,to:6,kind:'filler'}, {from:7,to:10,kind:'arc',arcIndex:0}
    ]);
  });
  it('joins fillers across arc boundaries and retains both original arc indices', () => {
    expect(build(8,[{name:'A',from:1,to:4},{name:'B',from:5,to:8}],[4,5].map(ep=>({ep,kind:'filler'})))).toEqual([
      {from:1,to:3,kind:'arc',arcIndex:0},{from:4,to:5,kind:'filler'},{from:6,to:8,kind:'arc',arcIndex:1}
    ]);
  });
  it('does not drop more than 80 fillers, groups all 91', () => {
    expect(build(220, [], Array.from({length:91}, (_,i)=>({ep:i+100,kind:'filler'})))).toEqual([
      {from:1,to:99,kind:'episodes'},{from:100,to:190,kind:'filler'},{from:191,to:220,kind:'episodes'}
    ]);
  });
  it('keeps recaps separate and ignores out-of-bounds/duplicate episodes', () => {
    expect(build(4,[],[{ep:0,kind:'filler'},{ep:1,kind:'recap'},{ep:2,kind:'filler'},{ep:2,kind:'filler'},{ep:5,kind:'filler'}])).toEqual([
      {from:1,to:1,kind:'recap'},{from:2,to:2,kind:'filler'},{from:3,to:4,kind:'episodes'}
    ]);
  });
  it('does not imply unlabelled gaps are verified canon', () => {
    expect(build(6,[{name:'A',from:2,to:3}],[])).toEqual([
      {from:1,to:1,kind:'episodes'},{from:2,to:3,kind:'arc',arcIndex:0},{from:4,to:6,kind:'episodes'}
    ]);
  });
  it('formats one episode and inclusive ranges', () => {
    expect(episodeRange(4,4)).toBe('серия 4');
    expect(episodeRange(4,6)).toBe('серии 4–6');
  });
});
