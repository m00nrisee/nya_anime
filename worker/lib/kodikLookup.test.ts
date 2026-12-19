import {describe,it,expect,vi} from 'vitest';
import {lookupKodikCatalog,kodikPreviewFetcher} from './kodikLookup';
const ctx={animeId:111,shikimoriId:20,aired:2,kind:'serial' as const,country:'UZ'};
const token='test-credential';
const fetcher=(response:Response)=>vi.fn(async()=>response);
describe('local provider metadata lookup',()=>{
 it('uses one fixed HTTPS endpoint, POST and exact external ID, never query credential',async()=>{
  const f=fetcher(Response.json({total:0,results:[]}));
  const out=await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch);
  const [url,opts]=f.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://v1.kod-api.com/search');
  expect(opts.method).toBe('POST');expect(opts.redirect).toBe('manual');
  const p=new URLSearchParams(String(opts.body));expect(p.get('token')).toBe(token);expect(p.get('shikimori_id')).toBe('20');expect(p.get('not_blocked_in')).toBe('UZ');
  expect(p.get('with_episodes')).toBe('true');expect(out).toEqual({state:'unavailable',reason:'title_not_available'});
 });
 it('does not fetch with invalid configuration',async()=>{const f=fetcher(Response.json({}));await lookupKodikCatalog(ctx,'',f as unknown as typeof fetch);await lookupKodikCatalog({...ctx,country:'XX'},token,f as unknown as typeof fetch);expect(f).not.toHaveBeenCalled();});
 it('does not reveal provider errors or token',async()=>{const f=fetcher(new Response(token,{status:401}));expect(await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch)).toEqual({state:'unavailable',reason:'provider_unavailable',diagnostic:'upstream_http_error',httpStatus:401});});
 it('rejects oversized or invalid responses',async()=>{const f=fetcher(new Response('bad',{headers:{'content-length':String(5*1024*1024)}}));expect((await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch)).state).toBe('unavailable');});
 it('returns only a fixed safe diagnostic for a thrown network exception',async()=>{
  const f=vi.fn(async()=>{throw new Error(token);});
  expect(await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch)).toEqual({state:'unavailable',reason:'provider_unavailable',diagnostic:'request_failed'});
 });
 it('returns bounded configuration and decoding diagnostics without response text',async()=>{
  const f=fetcher(new Response('bad'));
  expect(await lookupKodikCatalog(ctx,'bad token',f as unknown as typeof fetch)).toMatchObject({diagnostic:'invalid_token_configuration'});
  expect(await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch)).toMatchObject({diagnostic:'invalid_json'});
  expect(await lookupKodikCatalog(ctx,token,fetcher(new Response(new Uint8Array([255]))) as unknown as typeof fetch)).toMatchObject({diagnostic:'body_decode_failed'});
  expect(await lookupKodikCatalog(ctx,token,fetcher(new Response('too big',{headers:{'content-length':String(5*1024*1024)}})) as unknown as typeof fetch)).toMatchObject({diagnostic:'body_too_large'});
 });
 it('assembles UTF-8 split between response chunks before decoding',async()=>{
  const bytes=new TextEncoder().encode(JSON.stringify({total:1,results:[{shikimori_id:20,type:'anime-serial',translation:{id:735,title:'Озвучка',type:'voice'},blocked_countries:[],blocked_seasons:{},seasons:{'1':{episodes:{'1':'test'}}}}]}));
  const response=new Response(new ReadableStream({start(c){for(const b of bytes)c.enqueue(new Uint8Array([b]));c.close();}}));
  expect(await lookupKodikCatalog(ctx,token,fetcher(response) as unknown as typeof fetch)).toMatchObject({state:'available',episodes:[{number:1,tracks:[{id:'735',label:'Озвучка'}]}]});
 });
 it('identifies rejected catalog shape separately from transport errors',async()=>{
  expect(await lookupKodikCatalog(ctx,token,fetcher(Response.json({total:2,results:[]})) as unknown as typeof fetch)).toMatchObject({diagnostic:'catalog_rejected'});
 });
 it('uses fixed loopback metadata transport only on explicit opt-in',async()=>{
  const f=fetcher(Response.json({total:0,results:[]}));
  const direct=kodikPreviewFetcher(false,f as unknown as typeof fetch);
  expect(direct).toBe(f);
  const local=kodikPreviewFetcher(true,f as unknown as typeof fetch);
  await expect(local('https://example.com',{method:'POST'})).rejects.toThrow();
  expect(f).not.toHaveBeenCalled();
  await lookupKodikCatalog(ctx,token,local);
  const [url,opts]=f.mock.calls[0] as unknown as [string,RequestInit];expect(url).toBe('http://127.0.0.1:8789/kodik/search');expect(opts.redirect).toBe('manual');
 });
 it('rejects redirects without following or returning their destination',async()=>{
  const f=fetcher(new Response(null,{status:302,headers:{location:'https://example.com/?secret='+token}}));
  const result=await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch);
  expect(result).toEqual({state:'unavailable',reason:'provider_unavailable',diagnostic:'upstream_http_error',httpStatus:302});
  expect(f).toHaveBeenCalledTimes(1);
 });
});

it('reuses short-lived native provider lookups only within the same credential and territory',async()=>{
 const f=vi.fn(async()=>Response.json({total:0,results:[]}));
 vi.stubGlobal('fetch',f);
 try{
  const c={...ctx,shikimoriId:99900001};
  await lookupKodikCatalog(c,'cache-fixture');
  await lookupKodikCatalog(c,'cache-fixture');
  expect(f).toHaveBeenCalledTimes(1);
  await lookupKodikCatalog({...c,country:'JP'},'cache-fixture');
  await lookupKodikCatalog(c,'cache-fixture-other');
  expect(f).toHaveBeenCalledTimes(3);
 }finally{vi.unstubAllGlobals();}
});
