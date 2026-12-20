import {afterEach,describe,expect,it,vi} from 'vitest';
import {latestEpisodePositions,partialPercent,readLocalResume,readSeek,roomCode,saveLocalResume,urlSeek,type LocalResume} from '../playerContinuity';
const cp={position:120,duration:1200,played:[[0,120] as const],covered:120,complete:false};
const row:LocalResume={episode:2,position:120,duration:1200,complete:false,updatedAt:10,track:'5',hash:'a'.repeat(64),checkpoint:cp};
afterEach(()=>vi.unstubAllGlobals());
describe('player continuity and deep links',()=>{
 it('validates explicit moments including zero and rejects invalid episodes/time',()=>{
  expect(urlSeek('?ep=2&t=0',5)).toEqual({episode:2,t:0});
  expect(urlSeek('?ep=2&t=120.5',5)).toEqual({episode:2,t:120.5});
  for(const v of [{episode:0,t:1},{episode:6,t:1},{episode:2,t:Infinity},{episode:2,t:-1},{episode:'2',t:1}])expect(readSeek(v,5)).toBeNull();
  expect(urlSeek('?ep=2',5)).toBeNull();
  expect(roomCode('?room=abc123')).toBe('abc123');
  expect(roomCode('?room=../x')).toBeNull();
 });
 it('keeps the most recent position, not the largest position',()=>{
  const latest={...row,updatedAt:20,position:60};
  expect(latestEpisodePositions([latest,row]).get(2)).toEqual(latest);
  expect(partialPercent(latest)).toBe(5);
  expect(partialPercent({...latest,complete:true})).toBe(0);
 });
 it('retains the exact source checkpoint across browser reload and isolates account keys',()=>{
  const values=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)});
  saveLocalResume('account-a',row);saveLocalResume('account-a',{...row,updatedAt:20,checkpoint:{...cp,position:240},position:240});
  expect(readLocalResume('account-a')).toHaveLength(1);
  expect(readLocalResume('account-a')[0].position).toBe(240);
  expect(readLocalResume('account-b')).toEqual([]);
  saveLocalResume('account-a',{...row,track:'6'});
  expect(readLocalResume('account-a')).toHaveLength(2);
 });
});
