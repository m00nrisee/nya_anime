import {describe,expect,it} from 'vitest';
import {hideArcName,showArcNote,readStrictSpoilers,saveStrictSpoilers,readGuideSpoilers} from '../spoilerSettings';
describe('spoiler preferences',()=>{
 it('hides unfinished arc names in strict mode and never hides completed arc',()=>{expect(hideArcName(true,true,3,{from:1,to:10},0,0)).toBe(true);expect(hideArcName(true,true,10,{from:1,to:10},0,0)).toBe(false);});
 it('keeps existing standard mode behavior',()=>{expect(hideArcName(true,false,0,{from:10,to:20},1,-1)).toBe(true);expect(hideArcName(true,false,10,{from:10,to:20},1,1)).toBe(false);});
 it('hides future notes independent of range name',()=>{expect(showArcNote(true,4,{to:5})).toBe(false);expect(showArcNote(true,5,{to:5})).toBe(true);expect(showArcNote(false,0,{to:5})).toBe(true);});
 it('defaults safely when storage is inaccessible',()=>{const s={getItem(){throw Error()},setItem(){throw Error()}};expect(readStrictSpoilers(s)).toBe(false);expect(readGuideSpoilers(s)).toBe(true);expect(saveStrictSpoilers(true,s)).toBe(false);});
 it('persists explicit strict mode',()=>{const m=new Map<string,string>(),s={getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);}};expect(saveStrictSpoilers(true,s)).toBe(true);expect(readStrictSpoilers(s)).toBe(true);});
});
