import type {PlaybackSource} from '../../shared/playbackSource';
import {selectKodikSource} from './kodikSource';
import type { PlaybackCatalog } from '../../shared/playback';
import { normalizeKodikCatalog, type CatalogContext } from './kodikCatalog';
const ENDPOINT='https://v1.kod-api.com/search';
const MAX_BYTES=4*1024*1024;
const unavailable=():PlaybackCatalog=>({state:'unavailable',reason:'provider_unavailable'});
async function boundedJson(response:Response):Promise<unknown>{
 if(!response.body||Number(response.headers.get('content-length'))>MAX_BYTES)throw new Error('response size');
 const reader=response.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:false});
 let bytes=0,text='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BYTES)throw new Error('response size');text+=decoder.decode(value,{stream:true});}
  return JSON.parse(text+decoder.decode());
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
/** Explicit metadata lookup only. Credential goes in POST body to the fixed HTTPS host, never query/log/response.
 * No raw provider URL is returned; no retry or redirected request. Only local admin preview calls this function.
 */
async function lookupRaw(ctx:CatalogContext,token:string,fetcher:typeof fetch):Promise<unknown|null>{
 if(!token||token.length>256||/[\s\x00-\x1f]/.test(token)||!Number.isSafeInteger(ctx.shikimoriId)||ctx.shikimoriId<1||ctx.shikimoriId>1e9||! /^[A-Z]{2}$/.test(ctx.country)||['XX','ZZ'].includes(ctx.country))return null;
 const form=new URLSearchParams({token,shikimori_id:String(ctx.shikimoriId),types:ctx.kind==='movie'?'anime':'anime-serial',limit:'100',camrip:'false',not_blocked_in:ctx.country,...(ctx.kind==='serial'?{with_episodes:'true'}:{})});
 try{
  const response=await fetcher(ENDPOINT,{method:'POST',body:form,headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)return null;
  return await boundedJson(response);
 }catch{return null;}
}

export async function lookupKodikCatalog(ctx:CatalogContext,token:string,fetcher:typeof fetch=fetch):Promise<PlaybackCatalog>{
 const raw=await lookupRaw(ctx,token,fetcher);return raw===null?unavailable():normalizeKodikCatalog(raw,ctx);
}
export async function lookupKodikSource(ctx:CatalogContext,token:string,episode:number,trackId:string,origins:readonly string[],fetcher:typeof fetch=fetch):Promise<PlaybackSource>{
 const raw=await lookupRaw(ctx,token,fetcher);return raw===null?{state:'unavailable',reason:'provider_unavailable'}:selectKodikSource(raw,ctx,episode,trackId,origins);
}
