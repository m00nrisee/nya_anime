import {describe,it,expect} from 'vitest';
import {measuredTime} from './kodikWatchTime';
describe('partial viewing time',()=>{
 it('counts observed content and only independently matched skips without overlap',()=>{
 const cp={position:30,duration:100,played:[[10,30]] as const,covered:20,complete:false,approvedSkips:[[0,15],[80,90]] as const};
 const sample={...cp,played:[...cp.played],approvedSkips:[...cp.approvedSkips]};
 expect(measuredTime(sample,[])).toEqual({playedSeconds:20,creditedSeconds:20});
 expect(measuredTime(sample,[{kind:'op',start:0,end:20}])).toEqual({playedSeconds:20,creditedSeconds:30});
 });
});
