import type {PlaybackSource} from '../../shared/playbackSource';
import {normalizeKodikCatalog,type CatalogContext} from './kodikCatalog';
const object=(x:unknown):Record<string,unknown>|null=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
const unavailable=():PlaybackSource=>({state:'unavailable',reason:'title_not_available'});
export function authorizedTitle(ids:string|undefined,shikimoriId:number):boolean{
 return !!ids&&Number.isSafeInteger(shikimoriId)&&shikimoriId>0&&ids.split(',').map(x=>x.trim()).includes(String(shikimoriId));
}
export function parsePreviewOrigins(raw:string|undefined):string[]{
 if(!raw)return [];
 const values=raw.split(',').map(x=>x.trim()).filter(Boolean);
 if(values.length>10)return [];
 try{return [...new Set(values.map(v=>{const u=new URL(v);if(u.protocol!=='https:'||u.origin!==v||u.username||u.password||u.port)throw new Error();return v;}))];}catch{return [];}
}
/** Only direct single-episode or movie links from official response; no streams, redirects, arbitrary URLs or query credentials.
 * Legacy http/protocol-relative provider links are normalized to HTTPS on the identical approved host.
 */
function directLink(v:unknown,kind:CatalogContext['kind'],origins:readonly string[]):URL|null{
 if(typeof v!=='string'||v.length>500||v!==v.trim())return null;
 try{
  const u=new URL(v.startsWith('//')?'https:'+v:v);
  if(u.protocol==='http:')u.protocol='https:';
  const path=kind==='movie'?/^\/video\/\d+\/[a-zA-Z0-9]+\/\d+p$/:/^\/seria\/\d+\/[a-zA-Z0-9]+\/\d+p$/;
  if(u.protocol!=='https:'||!origins.includes(u.origin)||u.username||u.password||u.port||u.search||u.hash||!path.test(u.pathname))return null;
  return u;
 }catch{return null;}
}
export function selectKodikSource(raw:unknown,ctx:CatalogContext,episode:number,trackId:string,allowedOrigins:readonly string[]):PlaybackSource{
 if(!Number.isSafeInteger(episode)||episode<1||episode>ctx.aired||!/^\d{1,10}$/.test(trackId)||!allowedOrigins.length)return unavailable();
 const catalog=normalizeKodikCatalog(raw,ctx);
 if(catalog.state!=='available'||!catalog.episodes.find(e=>e.number===episode)?.tracks.some(t=>t.id===trackId))return unavailable();
 const rows=object(raw)?.results;
 if(!Array.isArray(rows))return unavailable();
 const sources=new Map<string,{url:URL;season:number}>();
 for(const value of rows){
  const row=object(value);if(!row||row.camrip===true)continue;
  const one=normalizeKodikCatalog({total:1,results:[row]},ctx);
  if(one.state!=='available'||!one.episodes.find(e=>e.number===episode)?.tracks.some(t=>t.id===trackId))continue;
  let season=1,link:unknown=row.link;
  if(ctx.kind==='serial'){
   const seasons=object(row.seasons);
   if(!seasons)continue;
   const positive=Object.keys(seasons).filter(s=>/^[1-9]\d{0,9}$/.test(s));
   if(ctx.season===undefined&&positive.length!==1)continue;
   season=ctx.season??Number(positive[0]);
   const item=object(object(seasons[String(season)])?.episodes)?.[String(episode)];
   link=typeof item==='string'?item:object(item)?.link;
  }
  const url=directLink(link,ctx.kind,allowedOrigins);if(url)sources.set(url.href+':'+season,{url,season});
 }
 // Conflicting sources are not silently selected.
 if(sources.size!==1)return unavailable();
 const result=[...sources.values()][0];
 return {state:'available',animeId:ctx.animeId,episode,season:result.season,trackId,url:result.url.href,origin:result.url.origin};
}
