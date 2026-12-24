import { describe, expect, it } from 'vitest';
import worker from './index';
import type { Env } from './env';

const env = {} as Env;
const exec = {} as ExecutionContext;
const request = (path: string, init?: RequestInit) =>
  worker.fetch(new Request('https://example.test' + path, init), env, exec);

describe('worker API smoke', () => {
  it('serves genres with protective headers', async () => {
    const res = await request('/api/genres');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
  it('keeps playback disabled without exposing provider data', async () => {
    const res = await request('/api/playback/status');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: 'disabled', reason: 'provider_not_configured' });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
  it('public mode requires explicit configuration and never trusts visitor country headers',async()=>{
    const flags={KODIK_PUBLIC_ENABLED:'1',KODIK_PUBLIC_SHIKIMORI_IDS:'20',KODIK_PUBLIC_COUNTRIES:'UZ',KODIK_PUBLIC_ORIGINS:'https://kodikplayer.com',KODIK_API_TOKEN:'fixture'} as Env;
    const fake=new Request('https://nyani.uk/api/playback/public-catalog/111',{headers:{'cf-ipcountry':'UZ','cf-connecting-ip':'192.0.2.1'}});
    expect(await(await worker.fetch(fake,flags,exec)).json()).toEqual({state:'disabled',reason:'provider_not_configured'});
    const countryRequest=(path:string,method='GET')=>{const req=new Request('https://nyani.uk'+path,{method});Object.defineProperty(req,'cf',{value:{country:'UZ'}});return req;};
    expect(await(await worker.fetch(countryRequest('/api/playback/status'),flags,exec)).json()).toEqual({state:'available'});
    expect(await(await worker.fetch(countryRequest('/api/playback/preview-source/111?episode=1&track=7'),flags,exec)).json()).toEqual({state:'disabled',reason:'provider_not_configured'});
    for(const [path,method] of [['public-progress/111','POST'],['public-progress/111','GET'],['public-resume/111','PUT'],['public-resume/111','GET'],['public-mark/111','PUT'],['public-time','GET']]){
      expect((await worker.fetch(countryRequest('/api/playback/'+path,method),flags,exec)).status).toBe(401);
    }
  });
  it('keeps catalog preview disabled on public host even when configured',async()=>{
    const res=await worker.fetch(new Request('https://example.test/api/playback/preview-catalog/111'),{KODIK_CATALOG_PREVIEW:'1',KODIK_API_TOKEN:'test',KODIK_PREVIEW_COUNTRY:'UZ'} as Env,exec);
    expect(await res.json()).toEqual({state:'disabled',reason:'provider_not_configured'});
  });
  it('keeps iframe source disabled on public host',async()=>{
    const res=await worker.fetch(new Request('https://example.test/api/playback/preview-source/111?episode=1&track=7'),{KODIK_CATALOG_PREVIEW:'1',KODIK_EMBED_PREVIEW:'1'} as Env,exec);
    expect(await res.json()).toEqual({state:'disabled',reason:'provider_not_configured'});
  });
  it('gates all player account routes before accessing data',async()=>{
    const flags={KODIK_CATALOG_PREVIEW:'1',KODIK_EMBED_PREVIEW:'1',LOCAL_BOOTSTRAP:'1',KODIK_PROGRESS_PREVIEW:'1'} as Env;
    for(const [path,method] of [['preview-progress','GET'],['preview-progress','POST'],['preview-resume','PUT'],['preview-resume','GET'],['preview-time','GET'],['preview-mark','PUT'],['preview-episodes','GET']]){
      const suffix='/api/playback/'+path+(path==='preview-time'?'':'/111');
      expect((await worker.fetch(new Request('https://example.test'+suffix,{method}),flags,exec)).status).toBe(403);
      expect((await worker.fetch(new Request('http://localhost'+suffix,{method}),flags,exec)).status).toBe(401);
      expect((await worker.fetch(new Request('http://localhost'+suffix,{method}),{...flags,KODIK_PROGRESS_PREVIEW:'0'},exec)).status).toBe(403);
    }
  });
  it('requires authentication for local catalog preview',async()=>{
    const res=await worker.fetch(new Request('http://localhost/api/playback/preview-catalog/111'),{KODIK_CATALOG_PREVIEW:'1'} as Env,exec);
    expect(res.status).toBe(401);
  });
  it('keeps AniSkip preview disabled on public host even with local opt-in', async () => {
    const res = await worker.fetch(new Request('https://example.test/api/anime/111/skip-times?episode=1&duration=1400'),{ANISKIP_PREVIEW:'1'} as Env,exec);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({state:'disabled',duration:0,segments:[]});
  });
  it('accepts multi-digit provider track IDs before checking skip configuration',async()=>{
    for(const track of ['7','610','1234567890']){
      const res=await request('/api/playback/public-skip-times/111?episode=1&duration=1400&track='+track);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({state:'disabled',duration:1400,segments:[]});
    }
    for(const track of ['0','01','610x','12345678901']){
      expect((await request('/api/playback/public-skip-times/111?episode=1&duration=1400&track='+track)).status).toBe(400);
    }
  });
  it('rejects invalid watch marker IDs without DB lookup', async () => {
    expect((await request('/api/anime/not-a-number/watch-markers')).status).toBe(400);
  });
  it('loads saved watch markers with a read-only DB query', async () => {
    const fakeEnv = { DB: { prepare: (sql: string) => {
      expect(sql).toBe('SELECT data FROM guides WHERE anime_id = ?');
      return { bind: (id: number) => {
        expect(id).toBe(111);
        return { first: async () => ({data: JSON.stringify({animeId:111,total:220,fillers:[{ep:101,kind:'filler'}]})}) };
      } };
    } } } as unknown as Env;
    const res = await worker.fetch(new Request('https://example.test/api/anime/111/watch-markers'), fakeEnv, exec);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({animeId:111,status:'available',markers:[{ep:101,kind:'filler'}],arcs:[]});
  });
  it('rejects unauthenticated admin requests', async () => {
    expect((await request('/api/admin/users')).status).toBe(401);
  });
  it('protects personal recommendations and annual statistics', async () => {
    expect((await request('/api/personal/recommendations')).status).toBe(401);
    expect((await request('/api/personal/wrapped')).status).toBe(401);
  });
  it('protects enrichment and file import',async()=>{
    expect((await request('/api/personal/import-entry',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status).toBe(401);
    expect((await request('/api/personal/story-search',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status).toBe(401);
  });
  it('protects social mutations and moderation',async()=>{
    for(const [path,method] of [['/api/social/me','GET'],['/api/social/me','PUT'],['/api/social/tops/1','POST'],['/api/social/profiles/test/report','POST'],['/api/social/profiles/test/compare','GET'],['/api/admin/social-reports','GET']]){
      expect((await request(path,{method,...(method==='GET'?{}:{headers:{'content-type':'application/json'},body:'{}'})})).status).toBe(401);
    }
  });
  it('protects community writes, messages and notifications',async()=>{
    for(const [path,method] of [['/api/anime/1/comments','POST'],['/api/comments/1','PUT'],['/api/comments/1','DELETE'],['/api/comments/1/like','POST'],['/api/comments/1/report','POST'],['/api/dm','GET'],['/api/dm/test','GET'],['/api/dm/test','POST'],['/api/dm/messages/1','DELETE'],['/api/notifications','GET'],['/api/community/counts','GET'],['/api/admin/community-reports','GET']]){
      expect((await request(path,{method,...(method==='GET'||method==='DELETE'?{}:{headers:{'content-type':'application/json'},body:'{}'})})).status).toBe(401);
    }
  });
  it('rejects unauthenticated tracker requests', async () => {
    expect((await request('/api/entries')).status).toBe(401);
  });
  it('rejects cross-origin mutation', async () => {
    expect((await request('/api/auth/login', { method: 'POST', headers: { origin: 'https://other.test' } })).status).toBe(403);
  });
  it('no longer serves the removed browser extension API', async () => {
    expect((await request('/api/ext/me')).status).toBe(404);
  });
});
