import type {PlaybackSource} from '../../shared/playbackSource';
import {validVideoDuration,type SkipSegment,type SkipTimesResult} from '../../shared/skipTimes';
import {lookupAniSkip} from './aniskip';
type Source=Extract<PlaybackSource,{state:'available'}>;
const MAX_BYTES=256*1024;
const cache=new Map<string,{until:number;metadata:string}>();
const seconds=(value:string):number=>{
 if(!/^\d{1,4}:\d{2}$/.test(value))return NaN;
 const parts=value.split(':').map(Number);
 return parts.length===2&&parts.every(Number.isSafeInteger)&&parts[0]>=0&&parts[1]>=0&&parts[1]<60?parts[0]*60+parts[1]:NaN;
};
/** Read only the declarative skip-button metadata from the authorized embed.
 * Never execute provider code, retrieve video URLs, or accept mixed/ambiguous intervals.
 * Intervals are unlabelled: only the position and length tell an opening from an ending. */
function extractMetadata(html:string):string{
 if(html.length>MAX_BYTES)return '';
 const matches=[...html.matchAll(/\bplayerSettings\.skipButton\s*=\s*parseSkipButton\(\s*(["'])([0-9:,\s-]{1,100})\1\s*,\s*(["'])anime\3\s*\)/g)];
 return matches.length===1?matches[0][2]:'';
}
function parseMetadata(metadata:string,duration:number):SkipSegment[]{
 if(!validVideoDuration(duration)||!metadata)return [];
 const intervals=metadata.split(',').map(v=>v.trim().split('-').map(v=>seconds(v.trim())));
 // Конец эндинга часто записан с запасом («21:20-24:00» при длине 23:35) — его обрезаем по видео.
 // Но если сегмент начинается уже после конца, метаданные от другой версии.
 if(intervals.length>6||intervals.some(r=>r.length!==2||!r.every(Number.isFinite)||r[1]-r[0]<2||r[1]-r[0]>300||r[0]>=duration-2||r[1]>duration+45))return [];
 const long=intervals.filter(([start,end])=>end-start>=40);
 const openings=long.filter(([start,end])=>start<=duration*.35&&end<=duration*.45),endings=long.filter(([start])=>start>=duration*.6);
 const out:SkipSegment[]=[];
 if(openings.length===1)out.push({kind:'op',start:openings[0][0],end:openings[0][1]});
 if(endings.length===1)out.push({kind:'ed',start:endings[0][0],end:Math.min(endings[0][1],duration)});
 return out;
}
export function parseKodikSkipMetadata(html:string,duration:number):SkipSegment[]{return parseMetadata(extractMetadata(html),duration);}
async function readMetadata(res:Response):Promise<string|null>{
 if(!res.ok||!res.body||!/^text\/html\b/i.test(res.headers.get('content-type')??'')||Number(res.headers.get('content-length'))>MAX_BYTES)return null;
 const reader=res.body.getReader(),buf=new Uint8Array(MAX_BYTES);let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(size+value.length>MAX_BYTES)return null;buf.set(value,size);size+=value.length;}
 return new TextDecoder().decode(buf.subarray(0,size));}
 finally{try{await reader.cancel();}catch{/* closed */}reader.releaseLock();}
}
/** Source is resolved by the server using the title, episode, territory and track.
 * Do not follow redirects or send credentials. Only parse metadata; iframe remains the player. */
export async function lookupPlaybackSkipTimes(source:Source,malId:number|null|undefined,duration:number,siteOrigin:string,fetcher:typeof fetch=fetch):Promise<SkipTimesResult>{
 if(!validVideoDuration(duration))return {state:'unavailable',duration,segments:[]};
 const key=source.url,hit=cache.get(key);
 let metadata='',failed=false;
 if(hit&&hit.until>Date.now())metadata=hit.metadata;
 else for(let attempt=0;attempt<2;attempt++){
  failed=true;
  try{
   const url=new URL(source.url);
   if(url.protocol!=='https:'||url.origin!==source.origin||url.username||url.password||url.search||url.hash){failed=false;break;}
   const res=await fetcher(url,{headers:{accept:'text/html',referer:siteOrigin+'/'},redirect:'manual',signal:AbortSignal.timeout(4000)});
   const html=await readMetadata(res);
   if(html===null)continue;
   failed=false;metadata=extractMetadata(html);
   if(cache.size>=128){const oldest=cache.keys().next().value;if(oldest!==undefined)cache.delete(oldest);}
   cache.set(key,{until:Date.now()+300000,metadata});
   break;
  }catch{/* Provider metadata is optional; one retry, no alternate hosts or credentials. */}
 }
 const segments=parseMetadata(metadata,duration);
 if(segments.length<2&&malId){
  // Недостающий сегмент ищем в открытой базе; данные самого источника важнее
  const other=await lookupAniSkip(malId,source.episode,duration,fetcher);
  for(const s of other.segments)if(!segments.some(x=>x.kind===s.kind||x.start<s.end&&x.end>s.start))segments.push(s);
  segments.sort((a,b)=>a.start-b.start);
  if(other.state==='unavailable')failed=true;
 }
 const retry=failed&&segments.length<2?{retry:true as const}:{};
 return {state:segments.length?'available':failed?'unavailable':'not_found',duration,segments,...retry};
}
