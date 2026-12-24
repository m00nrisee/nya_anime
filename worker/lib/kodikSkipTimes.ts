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
 * A single unlabelled interval may be an intro, outro or recap: leave it to the native button. */
function extractMetadata(html:string):string{
 if(html.length>MAX_BYTES)return '';
 const matches=[...html.matchAll(/\bplayerSettings\.skipButton\s*=\s*parseSkipButton\(\s*(["'])([0-9:,\s-]{1,100})\1\s*,\s*(["'])anime\3\s*\)/g)];
 return matches.length===1?matches[0][2]:'';
}
function parseMetadata(metadata:string,duration:number):SkipSegment[]{
 if(!validVideoDuration(duration)||!metadata)return [];
 const intervals=metadata.split(',').map(v=>v.trim().split('-').map(v=>seconds(v.trim())));
 if(intervals.length!==2||intervals.some(r=>r.length!==2||!r.every(Number.isFinite)||r[0]<0||r[1]-r[0]<2||r[1]-r[0]>300||r[1]>duration+.25))return [];
 const [[opStart,opEnd],[edStart,edEnd]]=intervals;
 // The opening must occur near the start and the ending near the end.
 if(opEnd>duration*.4||edStart<duration*.6||opEnd>edStart)return [];
 return [{kind:'op',start:opStart,end:opEnd},{kind:'ed',start:edStart,end:Math.min(edEnd,duration)}];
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
 let metadata='';
 if(hit&&hit.until>Date.now())metadata=hit.metadata;
 else try{
  const url=new URL(source.url);
  if(url.protocol==='https:'&&url.origin===source.origin&&!url.username&&!url.password&&!url.search&&!url.hash){
   const res=await fetcher(url,{headers:{accept:'text/html',referer:siteOrigin+'/'},redirect:'manual',signal:AbortSignal.timeout(4000)});
   const html=await readMetadata(res);
   if(html!==null){metadata=extractMetadata(html);
    if(cache.size>=128){const oldest=cache.keys().next().value;if(oldest!==undefined)cache.delete(oldest);}
    cache.set(key,{until:Date.now()+300000,metadata});
   }
  }
 }catch{/* Provider metadata is optional; no alternate hosts or credentials. */}
 const segments=parseMetadata(metadata,duration);
 if(segments.length)return {state:'available',duration,segments};
 return malId?lookupAniSkip(malId,source.episode,duration,fetcher):{state:'not_found',duration,segments:[]};
}
