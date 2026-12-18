import {describe,expect,it} from 'vitest';
import {creditCompleted,creditGuideRange,summarizeCredits} from '../../../shared/episodeCredit';
const marks=[{ep:2,kind:'filler' as const},{ep:3,kind:'recap' as const},{ep:5,kind:'filler' as const}];
describe('episode credits',()=>{
 it('counts only explicit known skips and full duration',()=>expect(summarizeCredits(creditGuideRange([],10,0,2,4,marks,1440))).toEqual({episodes:2,seconds:2880,fillers:1,recaps:1,unknownDuration:0}));
 it('does not duplicate repeated skips or earlier tracker progress',()=>{const a=creditGuideRange([],10,2,2,5,marks,1440);expect(summarizeCredits(creditGuideRange(a,10,2,2,5,marks,1440))).toMatchObject({episodes:2,fillers:1,recaps:1});});
 it('replaces skipped item with watched one and counts once',()=>{const a=creditGuideRange([],10,0,2,2,marks,1440);expect(summarizeCredits(creditCompleted(a,2,0,1450))).toEqual({episodes:1,seconds:1450,fillers:0,recaps:0,unknownDuration:0});});
 it('does not create fictitious duration',()=>expect(summarizeCredits(creditGuideRange([],10,0,2,2,marks,null))).toMatchObject({seconds:0,unknownDuration:1,episodes:1}));
 it('rejects wrong range or conflicted guide markers',()=>{expect(creditGuideRange([],10,0,4,2,marks,1440)).toEqual([]);expect(creditGuideRange([],10,0,2,2,[...marks,{ep:2,kind:'recap'}],1440)).toEqual([]);});
});
