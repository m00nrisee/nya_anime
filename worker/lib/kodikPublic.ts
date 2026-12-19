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
 if(!origins.length)return null;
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
