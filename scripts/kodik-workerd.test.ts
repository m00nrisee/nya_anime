import {describe,it,expect} from 'vitest';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

describe('Kodik adapter in the actual workerd compatibility environment',()=>{
 it('reads a bounded POST response and rejects redirects on compatibility_date 2025-09-01',async()=>{
  const requests:string[]=[];let redirect=false;
  const server=createServer(async(req,res)=>{
   requests.push(req.url??'');
   let raw='';for await(const chunk of req)raw+=chunk.toString();
   if(req.url!=='/metadata'||req.method!=='POST'||new URLSearchParams(raw).get('token')!=='fixture-only'){res.writeHead(403);res.end();return;}
   if(redirect){res.writeHead(302,{location:'/unexpected'});res.end();return;}
   res.setHeader('content-type','application/json');
   res.end(JSON.stringify({total:1,results:[{shikimori_id:20,type:'anime-serial',translation:{id:735,title:'Тест',type:'voice'},blocked_countries:[],blocked_seasons:{},seasons:{'1':{episodes:{'1':'fixture'}}}}]}));
  });
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  let mf:Miniflare|undefined;
  try{
   const address=server.address();if(!address||typeof address==='string')throw new Error('address');
   const bundle=await build({stdin:{contents:`
    import {lookupKodikCatalog} from './worker/lib/kodikLookup.ts';
    export default {async fetch(_request,env){
     return Response.json(await lookupKodikCatalog({animeId:111,shikimoriId:20,aired:2,kind:'serial',country:'UZ'},'fixture-only',(_url,init)=>fetch(env.MOCK_URL,init)));
    }};
   `,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
   mf=new Miniflare(convertV4MiniflareOptions({modules:true,compatibilityDate:'2025-09-01',cf:false,script:bundle.outputFiles[0].text,bindings:{MOCK_URL:'http://127.0.0.1:'+address.port+'/metadata'}}));
   expect(await (await mf.dispatchFetch('http://localhost/')).json()).toMatchObject({state:'available',episodes:[{number:1,tracks:[{id:'735',label:'Тест'}]}]});
   redirect=true;
   expect(await (await mf.dispatchFetch('http://localhost/')).json()).toMatchObject({state:'unavailable',diagnostic:'upstream_http_error',httpStatus:302});
   expect(requests).toEqual(['/metadata','/metadata']);
  }finally{
   try{await mf?.dispose();}finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
  }
 },20000);
});
