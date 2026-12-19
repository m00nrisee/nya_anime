/**
 * Deterministic, network-free stress regression for the real Worker entry point.
 * The limiter model is exact and local; it does not measure Cloudflare's
 * distributed WAF efficacy, network capacity or production latency.
 */
import {describe,it,expect,vi,beforeEach} from 'vitest';
import worker from '../index';
import type {Env} from '../env';
import {getAnime} from './yani';
vi.mock('./yani',async(original)=>({...await original<typeof import('./yani')>(),getAnime:vi.fn()}));
function limiter(max:number){
 const counts=new Map<string,number>();
 return {
  limit:vi.fn(async({key}:{key:string})=>{
   const n=(counts.get(key)??0)+1;counts.set(key,n);
   return {success:n<=max};
  }),
  reset:()=>counts.clear()
 };
}
function fixture(){
 const read=limiter(90),write=limiter(45),total=limiter(1200);
 const db=vi.fn(async()=>({meta:{changes:1}}));
 const env={KODIK_PUBLIC_ENABLED:'1',KODIK_PUBLIC_SHIKIMORI_IDS:'20',KODIK_PUBLIC_COUNTRIES:'UZ',KODIK_PUBLIC_ORIGINS:'https://kodikplayer.com',KODIK_API_TOKEN:'fixture',
  KODIK_EDGE_READ:read,KODIK_EDGE_WRITE:write,KODIK_EDGE_TOTAL:total,
  DB:{prepare:()=>({bind:()=>({run:db})})}
 } as unknown as Env;
 async function request(ip:string,path='/api/playback/public-availability/111',method='GET'){
  const req=new Request('https://nyani.uk'+path,{method,headers:{'cf-connecting-ip':ip,'origin':'https://nyani.uk','content-type':'application/json'},...(method==='GET'?{}:{body:'{}'})});
  Object.defineProperty(req,'cf',{value:{country:'UZ'}});
  return worker.fetch(req,env,{} as ExecutionContext);
 }
 return {read,write,total,db,request};
}
async function batch(count:number,fn:(i:number)=>Promise<Response>){
 const status:Record<number,number>={};
 // Small chunks avoid creating unbounded pending promises even in the simulator.
 for(let start=0;start<count;start+=25){
  const responses=await Promise.all(Array.from({length:Math.min(25,count-start)},(_,i)=>fn(start+i)));
  for(const r of responses){status[r.status]=(status[r.status]??0)+1;await r.body?.cancel();}
 }
 return status;
}

describe('playback admission under simulated traffic spikes (zero network traffic)',()=>{
 beforeEach(()=>{
  vi.clearAllMocks();
  vi.mocked(getAnime).mockResolvedValue({id:111,shikimoriId:20,kindAlias:'tv',statusAlias:'released',episodes:{count:1,aired:1}} as Awaited<ReturnType<typeof getAnime>>);
 });
 it('blocks a single-source burst before D1 and upstream and admits a separate visitor',async()=>{
  const f=fixture();
  expect(await batch(200,()=>f.request('192.0.2.1'))).toEqual({200:90,429:110});
  expect(f.db).toHaveBeenCalledTimes(90);
  expect(getAnime).toHaveBeenCalledTimes(90);
  expect(f.total.limit).toHaveBeenCalledTimes(90);
  expect((await f.request('192.0.2.2')).status).toBe(200);
 });
 it('enforces shared capacity across many synthetic identities in one simulated location',async()=>{
  const f=fixture();
  expect(await batch(1500,i=>f.request('2001:db8:'+i.toString(16)+'::1'))).toEqual({200:1200,429:300});
  expect(f.db).toHaveBeenCalledTimes(1200);
  expect(getAnime).toHaveBeenCalledTimes(1200);
  f.read.reset();f.write.reset();f.total.reset();
  expect((await f.request('192.0.2.3')).status).toBe(200);
 });
 it('applies the write limit even without a logged-in account, independently from reads',async()=>{
  const f=fixture();
  expect(await batch(100,()=>f.request('198.51.100.1','/api/playback/public-mark/111','PUT'))).toEqual({401:45,429:55});
  expect(f.db).not.toHaveBeenCalled();expect(getAnime).not.toHaveBeenCalled();
  expect((await f.request('198.51.100.1')).status).toBe(200);
 });
 it('groups addresses in a single documentation IPv6 subnet',async()=>{
  const f=fixture();
  expect(await batch(120,i=>f.request('2001:db8:abcd:12::'+(i+1).toString(16)))).toEqual({200:90,429:30});
  expect(f.db).toHaveBeenCalledTimes(90);
 });
 it('keeps unrelated endpoints outside the player-specific guard',async()=>{
  const f=fixture();
  await batch(91,()=>f.request('203.0.113.1'));
  const res=await f.request('203.0.113.1','/api/me');
  expect(res.status).toBe(200);
  expect(f.read.limit).toHaveBeenCalledTimes(91);
 });
});
