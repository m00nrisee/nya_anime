// Private local-development metadata transport; no video, arbitrary URL, CORS or public service.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const API='https://v1.kod-api.com/search';
const MAX_RESPONSE=4*1024*1024;
const MAX_REQUEST=4096;
const keys=new Set(['token','shikimori_id','types','limit','camrip','not_blocked_in','with_episodes']);
const validToken=t=>typeof t==='string'&&t.length>0&&t.length<=256&&!/[\s\x00-\x1f]/.test(t);
const validCountry=c=>typeof c==='string'&&/^[A-Z]{2}$/.test(c)&&!['XX','ZZ'].includes(c);
function same(a,b){
 if(!validToken(a)||!validToken(b))return false;
 const x=Buffer.from(a),y=Buffer.from(b);
 return x.length===y.length&&timingSafeEqual(x,y);
}
/** Only the exact metadata request produced by the Worker is accepted. */
export function validatedForm(raw,token,country){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>MAX_REQUEST||!validCountry(country))return null;
 const p=new URLSearchParams(raw),seen=new Set();
 for(const [key] of p){if(!keys.has(key)||seen.has(key))return null;seen.add(key);}
 if(!same(p.get('token'),token)||p.get('not_blocked_in')!==country||p.get('limit')!=='100'||p.get('camrip')!=='false')return null;
 const id=p.get('shikimori_id'),type=p.get('types');
 if(!id||!/^[1-9]\d{0,9}$/.test(id)||Number(id)>1_000_000_000)return null;
 if(type==='anime-serial'?p.get('with_episodes')!=='true':type!=='anime'||p.has('with_episodes'))return null;
 return new URLSearchParams({token,shikimori_id:id,types:type,limit:'100',camrip:'false',not_blocked_in:country,...(type==='anime-serial'?{with_episodes:'true'}:{})});
}
async function readBounded(response){
 if(!response.body||Number(response.headers.get('content-length'))>MAX_RESPONSE)throw new Error('body');
 const reader=response.body.getReader(),buffer=Buffer.alloc(MAX_RESPONSE);let n=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.byteLength>buffer.length)throw new Error('size');buffer.set(value,n);n+=value.byteLength;}
  return buffer.subarray(0,n);
 }finally{try{await reader.cancel();}catch{}try{reader.releaseLock();}catch{}}
}
export function createKodikDevBridge({token,country,fetcher=globalThis.fetch}){
 if(!validToken(token)||!validCountry(country))throw new Error('Kodik local token/country missing or invalid');
 return http.createServer(async(req,res)=>{
  res.setHeader('cache-control','no-store');
  res.setHeader('content-type','application/json; charset=utf-8');
  res.setHeader('x-content-type-options','nosniff');
  const reject=(status)=>{res.writeHead(status);res.end(JSON.stringify({error:'local_kodik_transport'}));};
  if(req.method!=='POST'||req.url!=='/kodik/search'||req.headers.host!=='127.0.0.1:'+req.socket.localPort||req.headers.origin||req.headers['sec-fetch-site'])return reject(403);
  if(!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers['content-type']??'')||Number(req.headers['content-length'])>MAX_REQUEST)return reject(400);
  req.setTimeout(5000,()=>req.destroy());
  let raw='',n=0;const chunks=[];
  try{for await(const chunk of req){n+=chunk.length;if(n>MAX_REQUEST)return reject(413);chunks.push(chunk);}raw=Buffer.concat(chunks).toString('utf8');}
  catch{return reject(400);}
  const form=validatedForm(raw,token,country);if(!form)return reject(403);
  try{
   const upstream=await fetcher(API,{method:'POST',body:form.toString(),headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},redirect:'manual',signal:AbortSignal.timeout(6500)});
   // Do not follow or expose Location; do not return provider error bodies.
   if(!upstream.ok){try{await upstream.body?.cancel();}catch{}return reject(upstream.status>=400&&upstream.status<=599?upstream.status:502);}
   const data=await readBounded(upstream);
   res.writeHead(200);res.end(data);
  }catch{return reject(502);}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  createKodikDevBridge({token:process.env.KODIK_API_TOKEN,country:process.env.KODIK_PREVIEW_COUNTRY})
   .listen(8789,'127.0.0.1',()=>console.log('Kodik local metadata bridge ready: 127.0.0.1:8789'));
 }catch{console.error('Kodik local bridge configuration invalid; check .dev.vars (do not share token).');process.exitCode=1;}
}
