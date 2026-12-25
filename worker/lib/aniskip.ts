import { parseAniSkip, fillMissingEnding, fillApproximate, validVideoDuration, type SkipTimesResult } from '../../shared/skipTimes';
const cache = new Map<string,{until:number; data:unknown}>();
const MAX_CACHE = 128;
const MAX_RESPONSE_BYTES = 65536;

async function readBoundedJson(res:Response):Promise<unknown>{
 if(!res.body||Number(res.headers.get('content-length'))>MAX_RESPONSE_BYTES)throw new Error('invalid response');
 const reader=res.body.getReader(),buf=new Uint8Array(MAX_RESPONSE_BYTES);let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>buf.length)throw new Error('response too large');buf.set(value,offset);offset+=value.byteLength;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(buf.subarray(0,offset)));
 }finally{try{await reader.cancel();}catch{/* closed */}reader.releaseLock();}
}
/** Фиксированный публичный endpoint; только GET. В локальном preview нет массового прокси. */
export async function lookupAniSkip(malId: number, episode: number, duration: number, fetcher: typeof fetch = fetch): Promise<SkipTimesResult> {
  const empty = (state: SkipTimesResult['state']): SkipTimesResult => ({state,duration,segments:[]});
  if (!Number.isSafeInteger(malId) || malId < 1 || !Number.isSafeInteger(episode) || episode < 1 || !validVideoDuration(duration)) return empty('unavailable');
  const requested = Math.round(duration);
  const url = new URL(`https://api.aniskip.com/v2/skip-times/${malId}/${episode}`);
  url.searchParams.append('types','op');
  url.searchParams.append('types','ed');
  url.searchParams.set('episodeLength',String(requested));
  const key = url.toString();
  const cached = cache.get(key);
  let raw: unknown;
  try {
    if (cached && cached.until > Date.now()) raw = cached.data;
    else {
      const res = await fetcher(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(5000),redirect:'manual'});
      if (res.status === 404) raw = {found:false};
      else {
        if (!res.ok) return empty('unavailable');
        if (Number(res.headers.get('content-length')) > MAX_RESPONSE_BYTES) return empty('unavailable');
        raw = await readBoundedJson(res);
      }
      if (cache.size >= MAX_CACHE) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(key,{until:Date.now()+5*60*1000,data:raw});
    }
  } catch { return empty('unavailable'); }
  let segments = parseAniSkip(raw,duration);
  // AniSkip's documented length=0 lists alternative cuts. Only accept a cut
  // matching the actual duration through the same strict parser.
  if(segments.length<2){
    const all=new URL(url);all.searchParams.set('episodeLength','0');
    const allKey=all.toString(),hit=cache.get(allKey);
    try{
      let alternatives:unknown;
      if(hit&&hit.until>Date.now())alternatives=hit.data;
      else{
        const res=await fetcher(all,{headers:{accept:'application/json'},signal:AbortSignal.timeout(5000),redirect:'manual'});
        if(res.status===404)alternatives={found:false};
        else if(res.ok&&Number(res.headers.get('content-length'))<=MAX_RESPONSE_BYTES){
          alternatives=await readBoundedJson(res);
        }
        if(alternatives!==undefined){if(cache.size>=MAX_CACHE){const oldest=cache.keys().next().value;if(oldest!==undefined)cache.delete(oldest);}cache.set(allKey,{until:Date.now()+5*60*1000,data:alternatives});}
      }
      const strict=parseAniSkip(alternatives,duration);
      // Keep exact results; search independently for the missing type. If the
      // alternative also gives the known type with different boundaries, don't mix cuts.
      const same=segments.every(s=>!strict.some(t=>t.kind===s.kind&&(Math.abs(s.start-t.start)>.25||Math.abs(s.end-t.end)>.25)));
      if(same){
        const merged=[...segments,...strict.filter(t=>!segments.some(s=>s.kind===t.kind))].sort((a,b)=>a.start-b.start);
        if(merged.length!==2||merged[0].kind==='op'&&merged[0].end<=merged[1].start)segments=merged;
        segments=fillMissingEnding(alternatives,duration,segments);
      }
      segments=fillApproximate(alternatives,duration,segments);
    }catch{/* no unverified timestamps */}
  }
  return segments.length ? {state:'available',duration,segments} : empty('not_found');
}
