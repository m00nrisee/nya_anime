import {describe,it,expect,vi} from 'vitest';
import {lookupKodikCatalog} from './kodikLookup';
const ctx={animeId:111,shikimoriId:20,aired:2,kind:'serial' as const,country:'UZ'};
const token='test-credential';
const fetcher=(response:Response)=>vi.fn(async()=>response);
describe('local provider metadata lookup',()=>{
 it('uses one fixed HTTPS endpoint, POST and exact external ID, never query credential',async()=>{
  const f=fetcher(Response.json({total:0,results:[]}));
  const out=await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch);
  const [url,opts]=f.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://v1.kod-api.com/search');
  expect(opts.method).toBe('POST');expect(opts.redirect).toBe('error');
  const p=opts.body as URLSearchParams;expect(p.get('token')).toBe(token);expect(p.get('shikimori_id')).toBe('20');expect(p.get('not_blocked_in')).toBe('UZ');
  expect(p.get('with_episodes')).toBe('true');expect(out).toEqual({state:'unavailable',reason:'title_not_available'});
 });
 it('does not fetch with invalid configuration',async()=>{const f=fetcher(Response.json({}));await lookupKodikCatalog(ctx,'',f as unknown as typeof fetch);await lookupKodikCatalog({...ctx,country:'XX'},token,f as unknown as typeof fetch);expect(f).not.toHaveBeenCalled();});
 it('does not reveal provider errors or token',async()=>{const f=fetcher(new Response(token,{status:401}));expect(await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch)).toEqual({state:'unavailable',reason:'provider_unavailable'});});
 it('rejects oversized or invalid responses',async()=>{const f=fetcher(new Response('bad',{headers:{'content-length':String(5*1024*1024)}}));expect((await lookupKodikCatalog(ctx,token,f as unknown as typeof fetch)).state).toBe('unavailable');});
});
