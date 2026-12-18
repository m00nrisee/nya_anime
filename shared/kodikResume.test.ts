import {describe,it,expect} from 'vitest';
import {parseKodikResume} from './kodikResume';
const cp={duration:100,position:50,played:[[0,20],[10,30]],approvedSkips:[[30,40]],complete:false,covered:999};
describe('Kodik resume data',()=>{
 it('normalizes saved coverage and ignores fabricated totals',()=>expect(parseKodikResume(cp)).toMatchObject({played:[[0,30]],covered:30,position:50,complete:false}));
 it('rejects invalid data and invented completion',()=>{
  expect(parseKodikResume({...cp,position:101})).toBeNull();
  expect(parseKodikResume({...cp,played:[[0,101]]})).toBeNull();
  expect(parseKodikResume({...cp,complete:true})).toMatchObject({complete:false});
 });
 it('preserves completed marker only when supported by coverage and position',()=>expect(parseKodikResume({...cp,position:99,played:[[0,99]],complete:true})).toMatchObject({complete:true}));
});
