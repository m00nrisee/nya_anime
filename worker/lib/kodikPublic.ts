import type {Env} from '../env';
import {authorizedTitle,parsePreviewOrigins} from './kodikSource';
import {limitAction} from './auth-limit';
import {HttpError} from './http';

export function publicPlaybackConfig(req:Request,env:Env,url:URL){
 if(env.KODIK_PUBLIC_ENABLED!=='1'||url.origin!=='https://nyani.uk'||!env.KODIK_API_TOKEN)return null;
 const country=req.cf?.country;
 if(typeof country!=='string'||!/^[A-Z]{2}$/.test(country)||['XX','ZZ'].includes(country))return null;
 const rawCountries=env.KODIK_PUBLIC_COUNTRIES;
 const countries=(rawCountries??'').split(',').map(v=>v.trim()).filter(Boolean);
 if(rawCountries!=='ALL'&&(!countries.includes(country)||countries.some(c=>!/^[A-Z]{2}$/.test(c)||['XX','ZZ'].includes(c))))return null;
 const ids=env.KODIK_PUBLIC_SHIKIMORI_IDS;
 if(!ids||(ids!=='ALL'&&!ids.split(',').every(v=>/^[1-9]\d{0,9}$/.test(v.trim()))))return null;
 const origins=parsePreviewOrigins(env.KODIK_PUBLIC_ORIGINS);
 if(!origins.length||origins.some(origin=>['nyani.uk','www.nyani.uk','localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname)))return null;
 return {country,ids,origins,token:env.KODIK_API_TOKEN};
}
/** ALL is an explicit owner authorization, never a provider restriction override. */
export const publicTitleAllowed=(config:{ids?:string},shikimoriId:number)=>config.ids==='ALL'?Number.isSafeInteger(shikimoriId)&&shikimoriId>0&&shikimoriId<1e10:authorizedTitle(config.ids,shikimoriId);
export async function limitPublicPlayback(req:Request,env:Env,scope='read'){
 const ip=req.headers.get('cf-connecting-ip');
 if(!ip||ip.length>64)throw new HttpError(403,'Источник запроса не подтверждён');
 await limitAction(env,'kodik-public:'+scope+':'+ip,scope==='write'?45:90,60,'Слишком много запросов к плееру. Попробуй через минуту.');
}

/** Public browser mutations must originate on the verified site, not only carry a session cookie. */
export function requirePublicPlaybackWrite(req:Request,url:URL){
 if(req.method==='GET')return;
 if(req.headers.get('origin')!==url.origin||req.headers.get('sec-fetch-site')==='cross-site'||!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')??''))
  throw new HttpError(403,'Чужой источник запроса');
}
export async function limitPublicAccountWrite(env:Env,userId:number){
 await limitAction(env,'kodik-account-write:'+userId,45,60,'Слишком много изменений просмотра. Попробуй через минуту.');
}
/** Enforce the limit while consuming the stream, including chunked requests with no length header. */
export async function readPlaybackBody(req:Request,maxBytes:number):Promise<Record<string,unknown>>{
 if(Number(req.headers.get('content-length'))>maxBytes)throw new HttpError(413,'Слишком большой запрос');
 if(!req.body)throw new HttpError(400,'Ожидался JSON');
 const reader=req.body.getReader();const buf=new Uint8Array(maxBytes);let offset=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;
   if(offset+value.byteLength>maxBytes)throw new HttpError(413,'Слишком большой запрос');
   buf.set(value,offset);offset+=value.byteLength;
  }
  const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(buf.subarray(0,offset)));
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('invalid object');
  return parsed;
 }catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'Ожидался JSON-объект');}
 finally{try{await reader.cancel();}catch{/* closed */}reader.releaseLock();}
}

/** Match the router's slash handling, including its legacy public metadata routes.
 * This runs before authorization, D1 and upstream work. Cloudflare's counters
 * are approximate and location-local, not a substitute for account quotas. */
export function isPlaybackEdgePath(pathname:string):boolean{
 const parts=pathname.split('/').filter(Boolean);
 return parts[0]==='api'&&(parts[1]==='playback'||(parts[1]==='anime'&&parts.length===4&&['skip-times','watch-markers'].includes(parts[3])));
}
export async function guardPlaybackEdge(req:Request,env:Env,url:URL){
 if(!isPlaybackEdgePath(url.pathname)||['localhost','127.0.0.1','[::1]'].includes(url.hostname))return;
 const limiter=req.method==='GET'||req.method==='HEAD'?env.KODIK_EDGE_READ:env.KODIK_EDGE_WRITE;
 // Older local unit-test fixtures and previous deployments may lack bindings.
 // The configured production Worker always supplies these bindings.
 if(!limiter||!env.KODIK_EDGE_TOTAL)return;
 const ip=req.headers.get('cf-connecting-ip');
 if(!ip||ip.length>64||!/^[a-fA-F0-9:.]+$/.test(ip))throw new HttpError(403,'Источник запроса не подтверждён');
 let key=ip;
 // Prevent trivial IPv6 rotation within the same /64, using URL canonicalization.
 if(ip.includes(':')){
  try{
   const canonical=new URL('http://['+ip+']').hostname.slice(1,-1);
   const [left,right]=canonical.split('::');
   const start=left?left.split(':'):[],end=right?right.split(':'):[];
   const groups=right===undefined?start:[...start,...Array(8-start.length-end.length).fill('0'),...end];
   if(groups.length!==8)throw new Error();
   key=groups.slice(0,4).map(x=>x.padStart(4,'0')).join(':')+'/64';
  }catch{throw new HttpError(403,'Источник запроса не подтверждён');}
 }
 if(!(await limiter.limit({key:'nya-player:'+key})).success||!(await env.KODIK_EDGE_TOTAL.limit({key:'nya-player-total'})).success)
  throw new HttpError(429,'Слишком много запросов к плееру. Попробуй через минуту.');
}
