import {describe,it,expect} from 'vitest';
import {planKodikProgress,type KodikProgressContext} from './kodikProgressPlan';
const context=(patch:Partial<KodikProgressContext>={}):KodikProgressContext=>({
 aired:10,contiguous:2,existing:new Map(),markers:[{ep:4,kind:'filler'},{ep:6,kind:'recap'}],nominalSeconds:1200,skipTimes:new Map(),...patch
});
const play=(episode:number,extra:Record<string,unknown>={})=>({episode,kind:'played',duration:100,position:100,ended:true,played:[[0,100]],...extra});
const filler=(episode:number)=>({episode,kind:'filler',explicit:true});
describe('Kodik tracker dry-run planner',()=>{
 it('credits out-of-order without inventing earlier episodes',()=>{
  expect(planKodikProgress([play(5)],context())).toEqual({state:'ready',rows:[{episode:5,kind:'played',seconds:100,action:'insert'}],contiguous:2,pending:[5]});
 });
 it('advances through played and known fillers, includes filler duration',()=>{
  expect(planKodikProgress([play(3),filler(4),play(5)],context())).toMatchObject({state:'ready',contiguous:5,pending:[],rows:[{episode:3,kind:'played'},{episode:4,kind:'filler',seconds:1200},{episode:5,kind:'played'}]});
 });
 it('never invents duration of unknown filler',()=>expect(planKodikProgress([filler(4)],context({nominalSeconds:null}))).toMatchObject({rows:[{seconds:null}]}));
 it('rejects unknown, conflicting, mixed or implicit skip',()=>{
  for(const claims of [[filler(5)],[{...filler(4),explicit:false}],[filler(6)]])expect(planKodikProgress(claims,context())).toMatchObject({state:'invalid'});
  expect(planKodikProgress([filler(4)],context({markers:[{ep:4,kind:'filler'},{ep:4,kind:'recap'}]}))).toMatchObject({state:'invalid'});
 });
 it('marks a terminal episode even with partial coverage, but counts only time actually observed',()=>{
  expect(planKodikProgress([play(3,{played:[[99,100]]})],context())).toMatchObject({state:'ready',rows:[{seconds:1}],contiguous:3});
  expect(planKodikProgress([play(3,{played:[]})],context())).toMatchObject({state:'ready',rows:[{seconds:0}]});
  for(const claim of [play(3,{ended:false}),play(3,{position:15}),play(3,{played:[[0,101]]})])expect(planKodikProgress([claim],context())).toMatchObject({state:'invalid'});
 });
 it('credits independently matched OP/ED without double-counting overlapping time',()=>{
  const ctx=context({skipTimes:new Map([[3,{duration:100,segments:[{kind:'op',start:0,end:20},{kind:'ed',start:85,end:100}]}]])});
  expect(planKodikProgress([play(3,{played:[[20,90]],approvedSkips:[[0,20],[85,100]]})],ctx)).toMatchObject({state:'ready',contiguous:3});
  expect(planKodikProgress([play(3,{played:[[0,20]],approvedSkips:[[0,20],[85,100]]})],ctx)).toMatchObject({state:'ready',rows:[{seconds:35}]});
  expect(planKodikProgress([play(3,{played:[[20,90]],approvedSkips:[[0,21],[85,100]]})],ctx)).toMatchObject({state:'invalid'});
  expect(planKodikProgress([play(3,{played:[[20,100]],approvedSkips:[[0,20]]})],context())).toMatchObject({state:'invalid'});
 });
 it('idempotent duplicate claims, existing history and contiguous known rows',()=>{
  const ctx=context({existing:new Map([[4,'filler'],[5,'played']])});
  expect(planKodikProgress([play(3),play(3),filler(4),play(5),play(2)],ctx)).toMatchObject({rows:[{episode:3,action:'insert'}],contiguous:5,pending:[]});
 });
 it('replaces a known filler skip with actual playback without double count',()=>{
  expect(planKodikProgress([play(4)],context({contiguous:5,existing:new Map([[4,'filler']])}))).toMatchObject({rows:[{episode:4,kind:'played',action:'replace_skip'}],contiguous:5});
 });
 it('rejects future episodes and oversized payload',()=>{
  expect(planKodikProgress([play(11)],context())).toMatchObject({state:'invalid'});
  expect(planKodikProgress(Array.from({length:129},()=>play(3)),context())).toMatchObject({state:'invalid'});
 });
});

it('counts a long final skip only if its ending is verified and no more than 20 story seconds remain',()=>{
 const claim=play(3,{duration:200,position:200,played:[[0,100]],tailSkipped:[100,200]});
 const ctx=context({skipTimes:new Map([[3,{duration:200,segments:[{kind:'ed',start:100,end:180}]}]])});
 expect(planKodikProgress([claim],ctx)).toMatchObject({state:'ready',rows:[{seconds:200}]});
 expect(planKodikProgress([claim],context())).toMatchObject({state:'invalid'});
 expect(planKodikProgress([{...claim,tailSkipped:[99,200]}],ctx)).toMatchObject({state:'invalid'});
});
