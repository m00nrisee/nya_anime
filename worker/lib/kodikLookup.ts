import {sha256} from './auth';
import type {PlaybackSource} from '../../shared/playbackSource';
import {selectKodikSource} from './kodikSource';
import type { PlaybackCatalog } from '../../shared/playback';
import { normalizeKodikCatalog, type CatalogContext } from './kodikCatalog';
const ENDPOINT='https://v1.kod-api.com/search';
const MAX_BYTES=4*1024*1024;
type Diagnostic='invalid_token_configuration'|'invalid_title_id'|'invalid_country'|'request_timeout'|'request_failed'|'upstream_http_error'|'body_missing'|'body_too_large'|'body_read_failed'|'body_decode_failed'|'invalid_json'|'catalog_rejected';
interface Failure {diagnostic:Diagnostic;httpStatus?:number}
type RawResult={ok:true;data:unknown;size:number}|({ok:false}&Failure);
const fail=(diagnostic:Diagnostic,httpStatus?:number):RawResult=>({ok:false,diagnostic,...(httpStatus===undefined?{}:{httpStatus})});
function unavailable(f:Failure){
 return {state:'unavailable' as const,reason:'provider_unavailable' as const,diagnostic:f.diagnostic,...(f.httpStatus===undefined?{}:{httpStatus:f.httpStatus})};
}
const nativeFetch:typeof fetch=(input,init)=>globalThis.fetch(input,init);
/** The caller already enforces loopback + local admin + explicit preview opt-in.
 * Fixed loopback target only, no arbitrary URL or fallback after provider denial. */
export function kodikPreviewFetcher(localBridge:boolean,fetcher:typeof fetch=nativeFetch):typeof fetch{
 if(!localBridge)return fetcher;
 return (input,init)=>{
  if(input!==ENDPOINT||init?.method!=='POST')return Promise.reject(new Error('invalid preview transport'));
  return fetcher('http://127.0.0.1:8789/kodik/search',{...init,redirect:'manual'});
 };
}
async function boundedJson(response:Response):Promise<RawResult>{
 if(!response.body)return fail('body_missing');
 if(Number(response.headers.get('content-length'))>MAX_BYTES)return fail('body_too_large');
 // Buffer at most MAX_BYTES; decode once to avoid differences in streaming
 // TextDecoder support between Node and workerd.
 const buf=new Uint8Array(MAX_BYTES);let bytes=0;
 const reader=response.body.getReader();
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if(bytes+value.byteLength>MAX_BYTES)return fail('body_too_large');
   buf.set(value,bytes);bytes+=value.byteLength;
  }
 }catch{return fail('body_read_failed');}
 finally{
  try{await reader.cancel();}catch{/* already closed */}
  try{reader.releaseLock();}catch{/* already released */}
 }
 let text:string;
 try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(buf.subarray(0,bytes));}
 catch{return fail('body_decode_failed');}
 try{return {ok:true,data:JSON.parse(text),size:bytes};}catch{return fail('invalid_json');}
}
/** Explicit local-only preview; credential is POST body to the fixed HTTPS host.
 * No redirects, no raw provider response or exception messages in diagnostics. */
async function lookupRawUncached(ctx:CatalogContext,token:string,fetcher:typeof fetch):Promise<RawResult>{
 if(!token||token.length>256||/[\s\x00-\x1f]/.test(token))return fail('invalid_token_configuration');
 if(!Number.isSafeInteger(ctx.shikimoriId)||ctx.shikimoriId<1||ctx.shikimoriId>1e9)return fail('invalid_title_id');
 if(!/^[A-Z]{2}$/.test(ctx.country)||['XX','ZZ'].includes(ctx.country))return fail('invalid_country');
 const form=new URLSearchParams({token,shikimori_id:String(ctx.shikimoriId),types:ctx.kind==='movie'?'anime':'anime-serial',limit:'100',camrip:'false',not_blocked_in:ctx.country,...(ctx.kind==='serial'?{with_episodes:'true'}:{})});
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),8000);
 try{
  const response=await fetcher(ENDPOINT,{method:'POST',body:form.toString(),headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},redirect:'manual',signal:controller.signal});
  // manual is supported on our 2025 compatibility date; reject every non-2xx without following Location.
  if(!response.ok)return fail('upstream_http_error',response.status);
  const parsed=await boundedJson(response);
  return controller.signal.aborted?fail('request_timeout'):parsed;
 }catch{return fail(controller.signal.aborted?'request_timeout':'request_failed');}
 finally{clearTimeout(timer);}
}

// Short, bounded isolate-local cache. Never use cached entries across countries,
// provider credentials or media kinds. Each caller still normalizes restrictions.
const rawCache=new Map<string,{until:number;value:Extract<RawResult,{ok:true}>}>();
async function lookupRaw(ctx:CatalogContext,token:string,fetcher:typeof fetch):Promise<RawResult>{
 if(fetcher!==nativeFetch||!token||token.length>256||/[\s\x00-\x1f]/.test(token))return lookupRawUncached(ctx,token,fetcher);
 const key=JSON.stringify([await sha256(token),ctx.shikimoriId,ctx.country,ctx.kind]);
 const hit=rawCache.get(key);
 if(hit&&hit.until>Date.now())return hit.value;
 const value=await lookupRawUncached(ctx,token,fetcher);
 if(value.ok&&value.size<=512*1024){
  if(rawCache.size>=12){const oldest=rawCache.keys().next().value;if(oldest!==undefined)rawCache.delete(oldest);}
  rawCache.set(key,{until:Date.now()+20000,value});
 }
 return value;
}
export async function lookupKodikCatalog(ctx:CatalogContext,token:string,fetcher:typeof fetch=nativeFetch):Promise<PlaybackCatalog&Partial<Failure>>{
 const raw=await lookupRaw(ctx,token,fetcher);if(!raw.ok)return unavailable(raw);
 const result=normalizeKodikCatalog(raw.data,ctx);
 return result.state==='unavailable'&&result.reason==='provider_unavailable'?{...result,diagnostic:'catalog_rejected'}:result;
}
export async function lookupKodikSource(ctx:CatalogContext,token:string,episode:number,trackId:string,origins:readonly string[],fetcher:typeof fetch=nativeFetch):Promise<PlaybackSource&Partial<Failure>>{
 const raw=await lookupRaw(ctx,token,fetcher);return raw.ok?selectKodikSource(raw.data,ctx,episode,trackId,origins):unavailable(raw);
}
