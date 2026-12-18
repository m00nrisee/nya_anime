import {describe,it,expect,vi} from 'vitest';
import {createKodikDevBridge,validatedForm} from './dev-kodik-bridge.mjs';
const token='test-secret';const country='UZ';
const form=()=>new URLSearchParams({token,shikimori_id:'20',types:'anime-serial',limit:'100',camrip:'false',not_blocked_in:country,with_episodes:'true'});
describe('local metadata bridge',()=>{
 it('accepts exact form only',()=>{expect(validatedForm(form().toString(),token,country)?.get('shikimori_id')).toBe('20');});
 it('rejects arbitrary URL, wrong token, country, missing filters, duplicate key',()=>{
  for(const [k,v] of [['url','https://example.com'],['token','other'],['not_blocked_in','RU'],['camrip','true'],['shikimori_id','NaN']]){
   const p=form();p.set(k,v);expect(validatedForm(p.toString(),token,country)).toBeNull();
  }
  const p=form();p.append('token',token);expect(validatedForm(p.toString(),token,country)).toBeNull();
 });
 it('rejects incomplete or oversized forms and movie with episodes',()=>{
  const p=form();p.delete('with_episodes');expect(validatedForm(p.toString(),token,country)).toBeNull();
  const q=form();q.set('types','anime');expect(validatedForm(q.toString(),token,country)).toBeNull();
  expect(validatedForm('a'.repeat(4097),token,country)).toBeNull();
 });
 it('forwards only fixed API, does not follow redirect or expose errors; rejects browser requests',async()=>{
  const f=vi.fn(async()=>new Response(JSON.stringify({total:0,results:[]}),{status:200}));
  const s=createKodikDevBridge({token,country,fetcher:f});
  await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));
  try{
   const a=s.address();if(!a||typeof a==='string')throw new Error('address');
   const u='http://127.0.0.1:'+a.port+'/kodik/search';
   const req={method:'POST',body:form()};
   expect((await fetch(u,{...req,headers:{origin:'https://example.com'}})).status).toBe(403);
   expect((await fetch(u+'?url=x',req)).status).toBe(403);
   const ok=await fetch(u,req);expect(ok.status).toBe(200);expect(await ok.json()).toEqual({total:0,results:[]});
   expect(f).toHaveBeenCalledTimes(1);
   const [url,opts]=f.mock.calls[0] as unknown as [string,RequestInit];expect(url).toBe('https://v1.kod-api.com/search');expect(opts.redirect).toBe('manual');
   f.mockResolvedValueOnce(new Response('private '+token,{status:403}));
   const denied=await fetch(u,req);expect(denied.status).toBe(403);expect(await denied.text()).not.toContain(token);
   f.mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://example.com'}}));
   const redir=await fetch(u,req);expect(redir.status).toBe(502);expect(redir.headers.get('location')).toBeNull();
  }finally{await new Promise<void>(r=>s.close(()=>r()));}
 });
});
