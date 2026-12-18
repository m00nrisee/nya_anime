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
  it('rejects unauthenticated admin requests', async () => {
    expect((await request('/api/admin/users')).status).toBe(401);
  });
  it('protects personal recommendations and annual statistics', async () => {
    expect((await request('/api/personal/recommendations')).status).toBe(401);
    expect((await request('/api/personal/wrapped')).status).toBe(401);
  });
  it('protects enrichment and file import',async()=>{
    expect((await request('/api/anime/111/encyclopedia')).status).toBe(401);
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
  it('preserves extension preflight', async () => {
    const res = await request('/api/ext/me', { method: 'OPTIONS' });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });
});
