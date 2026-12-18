import { describe,expect,it } from 'vitest';
import { activeSkipSegment,parseAniSkip, type SkipSegment } from '../../../shared/skipTimes';
import { creditExplicitSkip,creditedPlayback,updatePlaybackCheckpoint } from '../../../shared/playbackProgress';

const row = (skipType: string,startTime: number,endTime: number,episodeLength=1440) => ({skipType,episodeLength,interval:{startTime,endTime}});
const response = (...results: ReturnType<typeof row>[]) => ({found:true,results});
const op: SkipSegment = {kind:'op',start:30,end:120};
const ed: SkipSegment = {kind:'ed',start:1320,end:1440};
describe('opening and ending timestamps', () => {
  it('uses separate OP and ED for matching duration',()=>expect(parseAniSkip(response(row('ed',1320,1440),row('op',30,120)),1440)).toEqual([op,ed]));
  it('ignores a different cut or unknown duration',()=>expect(parseAniSkip(response(row('op',30,120,1420),row('ed',1320,1440,0)),1440)).toEqual([]));
  it('does not accept mixed opening or ending',()=>expect(parseAniSkip(response(row('mixed-op',30,120),row('mixed-ed',1320,1440)),1440)).toEqual([]));
  it('rejects invalid start/end ranges and excessive segments',()=>expect(parseAniSkip(response(row('op',-1,90),row('op',95,50),row('op',0,500),row('ed',1320,1450)),1440)).toEqual([]));
  it('deduplicates equivalent timestamps',()=>expect(parseAniSkip(response(row('op',30,120),row('op',30,120)),1440)).toEqual([op]));
  it('drops conflicting values for the same kind',()=>expect(parseAniSkip(response(row('op',30,120),row('op',40,130),row('ed',1320,1440)),1440)).toEqual([ed]));
  it('rejects overlapping OP and ED',()=>expect(parseAniSkip(response(row('op',30,120),row('ed',100,190)),1440)).toEqual([]));
  it('bounds a tiny ending discrepancy to video duration',()=>expect(parseAniSkip(response(row('ed',1320,1440.1,1440.1)),1440)).toEqual([ed]));
  it('activates skip only within the half-open interval',()=>{
    expect(activeSkipSegment(29,1440,[op,ed])).toBeNull();
    expect(activeSkipSegment(30,1440,[op,ed])).toEqual(op);
    expect(activeSkipSegment(120,1440,[op,ed])).toBeNull();
  });
  it('does not invent timestamps from absent data',()=>expect(parseAniSkip({found:false},1440)).toEqual([]));
});
describe('explicit skip progress accounting',()=>{
  it('credits only the remaining segment, not already watched time',()=>{
    const c=creditExplicitSkip(null,{position:60,duration:1440,played:[[0,60]]},op)!;
    expect(c.covered).toBe(60);
    expect(c.approvedSkips).toEqual([[60,120]]);
    expect(creditedPlayback(c)).toBe(120);
  });
  it('credits permitted OP and ED toward completion without falsifying actual played coverage',()=>{
    const a=creditExplicitSkip(null,{position:30,duration:1440,played:[[0,30]]},op)!;
    const b=creditExplicitSkip(a,{position:1320,duration:1440,played:[[120,1320]]},ed)!;
    expect(b.covered).toBe(1230);
    expect(creditedPlayback(b)).toBe(1440);
    expect(b.complete).toBe(true);
  });
  it('does not credit a skip outside its interval',()=>{
    const c=creditExplicitSkip(null,{position:200,duration:1440,played:[[0,10]]},op)!;
    expect(c.approvedSkips).toBeUndefined();
    expect(c.position).toBe(200);
  });
  it('does not duplicate skipped and replayed coverage',()=>{
    const a=creditExplicitSkip(null,{position:30,duration:1440,played:[[0,30]]},op)!;
    const b=updatePlaybackCheckpoint(a,{position:150,duration:1440,played:[[0,150]]})!;
    expect(creditedPlayback(b)).toBe(150);
  });
});
