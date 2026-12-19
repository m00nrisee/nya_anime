import {describe,it,expect} from 'vitest';
import {creditFinalSeconds,creditedPlayback,remainingStorySeconds,validatedTail} from '../../../shared/playbackProgress';
import {parseKodikResume} from '../../../shared/kodikResume';
describe('final seconds excluding ending',()=>{
 const cp={duration:200,position:180,played:[[0,180]] as [number,number][],covered:180,complete:false};
 const ed={kind:'ed' as const,start:100,end:180};
 it('credits up to 20 remaining seconds, not played time',()=>{
  const next=creditFinalSeconds(cp)!;
  expect(next.position).toBe(200);expect(creditedPlayback(next)).toBe(200);
  expect(parseKodikResume(next)?.covered).toBe(180);
 });
 it('allows only 20 seconds of remaining non-ending story',()=>{
  expect(remainingStorySeconds(100,200,[ed])).toBe(20);
  expect(remainingStorySeconds(99,200,[ed])).toBe(21);
  expect(creditFinalSeconds({...cp,position:99},[ed])).toBeNull();
  const next=creditFinalSeconds({...cp,position:100},[ed])!;
  expect(next.tailSkipped).toEqual([100,200]);
  expect(creditFinalSeconds({...cp,position:100})).toBeNull();
  expect(validatedTail(next.tailSkipped,200,200)).toBeUndefined();
  expect(validatedTail(next.tailSkipped,200,200,[ed])).toEqual([100,200]);
 });
 it('handles post-credit scenes and does not assume ending time',()=>{
  expect(remainingStorySeconds(90,200,[{kind:'ed',start:100,end:190}])).toBe(20);
  expect(remainingStorySeconds(90,200,[{kind:'ed',start:100,end:170}])).toBe(40);
  expect(creditFinalSeconds({...cp,position:179})).toBeNull();
  expect(parseKodikResume({...cp,position:200,tailSkipped:[0,201]})).toBeNull();
 });
});
