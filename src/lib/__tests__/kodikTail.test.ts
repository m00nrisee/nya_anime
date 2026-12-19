import {describe,it,expect} from 'vitest';
import {creditFinalSeconds,creditedPlayback} from '../../../shared/playbackProgress';
import {parseKodikResume} from '../../../shared/kodikResume';
import {measuredTime} from '../../../worker/lib/kodikWatchTime';
describe('final seconds',()=>{
 const cp={duration:100,position:96,played:[[0,96]] as [number,number][],covered:96,complete:false};
 it('credits only the remaining seconds, not played time',()=>{
  const next=creditFinalSeconds(cp)!;
  expect(next.position).toBe(100);expect(creditedPlayback(next)).toBe(100);
  expect(measuredTime(parseKodikResume(next)!,[])).toEqual({playedSeconds:96,creditedSeconds:100});
 });
 it('rejects early skips and forged tails',()=>{
  expect(creditFinalSeconds({...cp,position:94})).toBeNull();
  expect(parseKodikResume({...cp,position:100,tailSkipped:[94,100]})).toBeNull();
 });
});
