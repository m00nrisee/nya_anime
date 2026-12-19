import {describe,it,expect,vi} from 'vitest';
import type {Env} from '../env';
import {publicPlaybackConfig,publicTitleAllowed,requirePublicPlaybackWrite,readPlaybackBody,limitPublicAccountWrite,guardPlaybackEdge,isPlaybackEdgePath} from './kodikPublic';
import {registerKodikRoutes} from './kodikRoutes';
import {Router} from './http';
import type {Ctx} from '../routes';
import {getAnime} from './yani';
import {lookupKodikCatalog,lookupKodikSource,kodikPreviewFetcher} from './kodikLookup';

vi.mock('./yani',async(original)=>({...await original<typeof import('./yani')>(),getAnime:vi.fn()}));
vi.mock('./kodikLookup',async(original)=>({...await original<typeof import('./kodikLookup')>(),lookupKodikCatalog:vi.fn(),lookupKodikSource:vi.fn(),kodikPreviewFetcher:vi.fn(()=>fetch)}));
const env={KODIK_PUBLIC_ENABLED:'1',KODIK_PUBLIC_SHIKIMORI_IDS:'20',KODIK_PUBLIC_COUNTRIES:'UZ',KODIK_PUBLIC_ORIGINS:'https://kodikplayer.com',KODIK_API_TOKEN:'fixture',KODIK_LOCAL_BRIDGE:'1',DB:{prepare:()=>({bind:()=>({run:async()=>({meta:{changes:1}})})})}} as unknown as Env;
function request(path:string,country?:string,host='https://nyani.uk'){
 const req=new Request(host+path,{headers:{'cf-connecting-ip':'192.0.2.1','cf-ipcountry':'UZ'}});
 if(country!==undefined)Object.defineProperty(req,'cf',{value:{country}});
 return req;
}
const config=(country?:string,patch:Partial<Env>={},host?:string)=>{const req=request('/',country,host);return publicPlaybackConfig(req,{...env,...patch},new URL(req.url));};
describe('public playback authorization',()=>{
 it('fails closed for missing or unapproved country, host, flags, origins and identifiers',()=>{
  for(const country of [undefined,'XX','T1','US'])expect(config(country)).toBeNull();
  expect(config('UZ',{},'https://example.com')).toBeNull();
  expect(config('UZ',{KODIK_PUBLIC_ENABLED:'0'})).toBeNull();
  expect(config('UZ',{KODIK_PUBLIC_SHIKIMORI_IDS:'*'})).toBeNull();
  expect(config('UZ',{KODIK_PUBLIC_ORIGINS:'http://kodikplayer.com'})).toBeNull();
  expect(config('UZ',{KODIK_PUBLIC_ORIGINS:'https://nyani.uk'})).toBeNull();
  expect(config('UZ',{KODIK_PUBLIC_COUNTRIES:'UZ,*'})).toBeNull();
  expect(config('UZ')?.country).toBe('UZ');
  expect(publicTitleAllowed(config('UZ')!,20)).toBe(true);
  expect(publicTitleAllowed(config('UZ')!,21)).toBe(false);
 });
 it('supports explicitly authorized global coverage without weakening the origin or country checks',()=>{
  const all={KODIK_PUBLIC_SHIKIMORI_IDS:'ALL',KODIK_PUBLIC_COUNTRIES:'ALL'};
  for(const c of ['UZ','US','JP'])expect(config(c,all)?.country).toBe(c);
  for(const c of [undefined,'XX','ZZ','T1'])expect(config(c,all)).toBeNull();
  expect(config('UZ',all,'https://example.com')).toBeNull();
  expect(config('UZ',{...all,KODIK_PUBLIC_ENABLED:'0'})).toBeNull();
  expect(config('UZ',{...all,KODIK_PUBLIC_SHIKIMORI_IDS:'ALL,20'})).toBeNull();
  expect(config('UZ',{...all,KODIK_PUBLIC_COUNTRIES:'ALL,UZ'})).toBeNull();
  expect(publicTitleAllowed(config('JP',all)!,999)).toBe(true);
  expect(publicTitleAllowed(config('JP',all)!,0)).toBe(false);
 });
 it('allows guest catalog and source for an approved id, refuses other ids and never uses local bridge',async()=>{
  const router=new Router<Ctx>();registerKodikRoutes(router);
  const anime=(id:number,shikimoriId:number)=>({id,shikimoriId,kindAlias:'tv',statusAlias:'released',episodes:{count:1,aired:1}} as Awaited<ReturnType<typeof getAnime>>);
  vi.mocked(getAnime).mockImplementation(async id=>Number(id)===111?anime(111,20):anime(112,21));
  vi.mocked(lookupKodikCatalog).mockResolvedValue({state:'available',animeId:111,episodes:[{number:1,tracks:[{id:'7',label:'Test',kind:'dub'}]}]});
  vi.mocked(lookupKodikSource).mockResolvedValue({state:'available',animeId:111,episode:1,season:1,trackId:'7',origin:'https://kodikplayer.com',url:'https://kodikplayer.com/seria/1/fixture/720p'});
  async function get(path:string,country='UZ'){
   const req=request(path,country),url=new URL(req.url),m=router.match('GET',url.pathname)!;
   return (await m.h(req,{env,url,exec:{} as ExecutionContext},m.params)).json();
  }
  expect(await get('/api/playback/public-availability/111')).toEqual({animeId:111,available:true});
  expect(await get('/api/playback/public-availability/112')).toEqual({animeId:112,available:false});
  expect(await get('/api/playback/public-catalog/111')).toMatchObject({state:'available'});
  expect(await get('/api/playback/public-source/111?episode=1&track=7')).toMatchObject({state:'available'});
  expect(await get('/api/playback/public-source/112?episode=1&track=7')).toMatchObject({state:'unavailable'});
  expect(await get('/api/playback/public-source/111?episode=1&track=7','US')).toMatchObject({state:'disabled'});
  expect(lookupKodikSource).toHaveBeenCalledTimes(1);
  expect(lookupKodikSource).toHaveBeenCalledWith(expect.objectContaining({country:'UZ',shikimoriId:20}),'fixture',1,'7',['https://kodikplayer.com'],expect.any(Function));
  expect(kodikPreviewFetcher).toHaveBeenCalledWith(false);
  const allEnv={...env,KODIK_PUBLIC_SHIKIMORI_IDS:'ALL',KODIK_PUBLIC_COUNTRIES:'ALL'};
  const req=request('/api/playback/public-catalog/112','JP'),url=new URL(req.url),m=router.match('GET',url.pathname)!;
  await m.h(req,{env:allEnv,url,exec:{} as ExecutionContext},m.params);
  expect(lookupKodikCatalog).toHaveBeenLastCalledWith(expect.objectContaining({country:'JP',shikimoriId:21}),'fixture',expect.any(Function));
 });
});

describe('public playback write hardening',()=>{
 it('requires exact same-origin JSON on mutations',()=>{
  const url=new URL('https://nyani.uk/api/playback/public-mark/111');
  const write=(headers:Record<string,string>)=>new Request(url,{method:'PUT',headers});
  expect(()=>requirePublicPlaybackWrite(write({'origin':url.origin,'content-type':'application/json'}),url)).not.toThrow();
  for(const headers of [{},{origin:'https://elsewhere.example','content-type':'application/json'},{origin:url.origin,'content-type':'text/plain'},{origin:url.origin,'content-type':'application/json','sec-fetch-site':'cross-site'}])
   expect(()=>requirePublicPlaybackWrite(write(headers as Record<string,string>),url)).toThrow();
 });
 it('rejects oversized streamed JSON and arrays, accepts a bounded object',async()=>{
  const make=(body:string)=>new Request('https://nyani.uk',{method:'POST',body});
  await expect(readPlaybackBody(make('{"x":true}'),32)).resolves.toEqual({x:true});
  await expect(readPlaybackBody(make('[]'),32)).rejects.toMatchObject({status:400});
  await expect(readPlaybackBody(make('{"x":"'+ 'a'.repeat(40)+'"}'),32)).rejects.toMatchObject({status:413});
 });
 it('fails closed if the account write quota cannot reserve a hit',async()=>{
  const limited={DB:{prepare:()=>({bind:()=>({run:async()=>({meta:{changes:0}})})})}} as unknown as Env;
  await expect(limitPublicAccountWrite(limited,1)).rejects.toMatchObject({status:429});
 });
});

describe('edge admission control',()=>{
 it('protects only player and player metadata, including alternate slash forms',()=>{
  for(const path of ['/api/playback/public-source/111','/api//playback/public-progress/111','/api/anime/111/skip-times','/api/anime/111/watch-markers'])expect(isPlaybackEdgePath(path)).toBe(true);
  for(const path of ['/api/entries','/api/anime/111','/api/auth/login','/api/schedule'])expect(isPlaybackEdgePath(path)).toBe(false);
 });
 it('rejects an exhausted address before the shared limit or D1',async()=>{
  const read=vi.fn(async()=>({success:false})),total=vi.fn(async()=>({success:true}));
  const patch={...env,KODIK_EDGE_READ:{limit:read},KODIK_EDGE_TOTAL:{limit:total},DB:{prepare:()=>{throw Error('D1 must not be used')}}} as unknown as Env;
  const req=request('/api/playback/public-catalog/111','UZ');
  await expect(guardPlaybackEdge(req,patch,new URL(req.url))).rejects.toMatchObject({status:429});
  expect(read).toHaveBeenCalledTimes(1);expect(total).not.toHaveBeenCalled();
 });
 it('rejects exceeded shared capacity and separates reads and writes',async()=>{
  const read=vi.fn(async()=>({success:true})),write=vi.fn(async()=>({success:true})),total=vi.fn(async()=>({success:false}));
  const patch={...env,KODIK_EDGE_READ:{limit:read},KODIK_EDGE_WRITE:{limit:write},KODIK_EDGE_TOTAL:{limit:total}};
  const req=new Request('https://nyani.uk/api/playback/public-mark/111',{method:'PUT',headers:{'cf-connecting-ip':'192.0.2.1'}});
  await expect(guardPlaybackEdge(req,patch,new URL(req.url))).rejects.toMatchObject({status:429});
  expect(write).toHaveBeenCalledTimes(1);expect(read).not.toHaveBeenCalled();
 });
 it('groups IPv6 rotations and leaves local preview alone',async()=>{
  const read=vi.fn(async()=>({success:true})),total=vi.fn(async()=>({success:true}));
  const patch={...env,KODIK_EDGE_READ:{limit:read},KODIK_EDGE_TOTAL:{limit:total}};
  for(const ip of ['2001:db8:abcd:12::1','2001:0db8:abcd:0012:ffff:eeee:dddd:cccc']){
   const req=new Request('https://nyani.uk/api/anime/111/watch-markers',{headers:{'cf-connecting-ip':ip}});
   await guardPlaybackEdge(req,patch,new URL(req.url));
  }
  expect(read.mock.calls[0]).toEqual(read.mock.calls[1]);
  const local=new Request('http://localhost:8787/api/playback/preview-source/111');
  await guardPlaybackEdge(local,patch,new URL(local.url));expect(read).toHaveBeenCalledTimes(2);
 });
});

it('private playback data and mutations reject guests before touching account data or provider',async()=>{
 const router=new Router<Ctx>();registerKodikRoutes(router);
 const protectedPaths:[string,string][]=[['GET','/api/playback/public-time'],['GET','/api/playback/public-progress/111'],['GET','/api/playback/public-resume/111'],['PUT','/api/playback/public-resume/111'],['POST','/api/playback/public-progress/111'],['PUT','/api/playback/public-mark/111']];
 for(const [method,path] of protectedPaths){
  const req=new Request('https://nyani.uk'+path,{method,headers:{origin:'https://nyani.uk','content-type':'application/json','cf-connecting-ip':'192.0.2.1'},...(method==='GET'?{}:{body:'{}'})});
  Object.defineProperty(req,'cf',{value:{country:'UZ'}});
  const url=new URL(req.url),match=router.match(method,url.pathname)!;
  await expect(match.h(req,{env,url,exec:{} as ExecutionContext},match.params)).rejects.toMatchObject({status:401});
 }
});
