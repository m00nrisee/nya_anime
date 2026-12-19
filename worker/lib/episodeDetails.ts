import {EPISODE_DETAILS_PAGE_SIZE,type EpisodeDetails} from '../../shared/playback';
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const title=(v:unknown)=>typeof v==='string'&&v.trim()&&v.length<=300&&!/[\x00-\x1f\x7f]/.test(v)&&!/^(?:episode|ep\.?|серия|эпизод)\s*#?\s*\d+\.?$/i.test(v.trim())?v.trim():undefined;
const image=(v:unknown)=>{if(typeof v!=='string'||v.length>2048)return undefined;try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:undefined;}catch{return undefined;}};
const bounds=(page:number,aired:number)=>({min:(page-1)*EPISODE_DETAILS_PAGE_SIZE+1,max:Math.min(page*EPISODE_DETAILS_PAGE_SIZE,aired)});
export function validMalId(raw:unknown):number|null {
 const n=typeof raw==='string'&&/^[1-9]\d{0,8}$/.test(raw)?Number(raw):raw;
 return typeof n==='number'&&Number.isSafeInteger(n)&&n>0&&n<=999999999?n:null;
}
export function mergeEpisodeDetails(jikan:unknown,anilist:unknown,page:number,aired:number,kitsu?:unknown):EpisodeDetails[]{
 const {min,max}=bounds(page,aired);const result=new Map<number,EpisodeDetails>();
 const data=obj(jikan).data;
 if(Array.isArray(data))for(const raw of data){const row=obj(raw),ep=row.mal_id;if(typeof ep!=='number'||!Number.isInteger(ep)||ep<min||ep>max)continue;const name=title(row.title)||title(row.title_romanji)||title(row.title_japanese);if(name)result.set(ep,{number:ep,title:name});}
 const media=obj(obj(obj(anilist).data).Media);
 if(Array.isArray(media.streamingEpisodes))for(const raw of media.streamingEpisodes){
  const row=obj(raw),name=typeof row.title==='string'&&row.title.length<=300?row.title.trim():undefined;const match=name?.match(/^Episode\s+(\d{1,6})(?:\s*[-:–—]\s*(.+))?$/i);if(!match)continue;
  const ep=Number(match[1]);if(ep<min||ep>max)continue;const prev=result.get(ep)??{number:ep};
  const thumb=image(row.thumbnail),episodeTitle=title(match[2]);result.set(ep,{...prev,...(!prev.title&&episodeTitle?{title:episodeTitle}:{}),...(!prev.thumbnail&&thumb?{thumbnail:thumb}:{})});
 }
 const rows=obj(kitsu).data;
 if(Array.isArray(rows))for(const raw of rows){
  const row=obj(raw),a=obj(row.attributes),ep=a.number;
  if(row.type!=='episodes'&&row.type!=='episode'||typeof ep!=='number'||!Number.isInteger(ep)||ep<min||ep>max)continue;
  const prev=result.get(ep)??{number:ep},names=obj(a.titles),ru=title(names.ru),name=ru||title(a.canonicalTitle)||title(names.en)||title(names.en_us)||title(names.en_jp)||title(names.ja_jp);
  const thumb=image(obj(a.thumbnail).original);
  result.set(ep,{...prev,...(ru||(!prev.title&&name)?{title:ru||name}:{}),...(!prev.thumbnail&&thumb?{thumbnail:thumb}:{})});
 }
 return [...result.values()].filter(e=>e.title||e.thumbnail).sort((a,b)=>a.number-b.number);
}
/** Never match by fuzzy title; ambiguous or mismatching mappings are ignored. */
export function exactKitsuAnime(raw:unknown,malId:number):string|null{
 const rows=obj(raw).data;if(!Array.isArray(rows))return null;
 const ids=new Set<string>();
 for(const x of rows){const row=obj(x),a=obj(row.attributes),item=obj(obj(obj(row.relationships).item).data);
  if(a.externalSite==='myanimelist/anime'&&String(a.externalId)===String(malId)&&item.type==='anime'&&typeof item.id==='string'&&/^[1-9]\d{0,9}$/.test(item.id))ids.add(item.id);
 }
 return ids.size===1?[...ids][0]:null;
}
async function readJson(res:Response,limit=1000000):Promise<unknown>{
 if(!res.ok||!res.body||Number(res.headers.get('content-length'))>limit)return null;
 const reader=res.body.getReader();const buf=new Uint8Array(limit);let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.byteLength>buf.length)return null;buf.set(value,offset);offset+=value.byteLength;}return JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(buf.subarray(0,offset)));}
 catch{return null;}finally{try{await reader.cancel();}catch{/* closed */}reader.releaseLock();}
}
export async function lookupEpisodeDetails(rawMalId:unknown,page:number,aired:number,fetcher:typeof fetch=fetch){
 const malId=validMalId(rawMalId);if(!malId||!Number.isSafeInteger(page)||page<1||page>Math.ceil(aired/EPISODE_DETAILS_PAGE_SIZE))return [];
 const {min,max}=bounds(page,aired);
 const cache=(globalThis as unknown as {caches?:{default?:Cache}}).caches?.default;
 const get=async(url:string,init:RequestInit={},cacheSeconds=0,limit=1000000)=>{
  const key=new Request('https://nyani.uk/__internal/episode-v2/'+encodeURIComponent(url));
  if(cacheSeconds)try{const hit=await cache?.match(key);if(hit)return await hit.json();}catch{/* optional */}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
  try{const raw=await readJson(await fetcher(url,{...init,signal:controller.signal,redirect:'manual',headers:{accept:'application/json',...init.headers}}),limit);
   if(raw!==null&&cacheSeconds)try{await cache?.put(key,new Response(JSON.stringify(raw),{headers:{'content-type':'application/json','cache-control':'public,max-age='+cacheSeconds}}));}catch{/* optional */}
   return raw;
  }catch{return null;}finally{clearTimeout(timer);}
 };
 const kitsuHeaders={accept:'application/vnd.api+json','content-type':'application/vnd.api+json'};
 const kitsu=async()=>{
  const params=new URLSearchParams({'filter[externalSite]':'myanimelist/anime','filter[externalId]':String(malId)});
  const mapping=await get('https://kitsu.io/api/edge/mappings?'+params,{headers:kitsuHeaders},3600);
  const id=exactKitsuAnime(mapping,malId);if(!id)return null;
  const q=new URLSearchParams({'page[limit]':String(EPISODE_DETAILS_PAGE_SIZE),'page[offset]':String(min-1),sort:'number','fields[episodes]':'number,titles,canonicalTitle,thumbnail'});
  return get('https://kitsu.io/api/edge/anime/'+id+'/episodes?'+q,{headers:kitsuHeaders},3600);
 };
 const [jikan,anilist,k,zip]=await Promise.all([
  get('https://api.jikan.moe/v4/anime/'+malId+'/episodes?page='+Math.ceil(min/100),{},3600),
  get('https://graphql.anilist.co',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({query:'query($id:Int){Media(idMal:$id,type:ANIME){idMal streamingEpisodes{title thumbnail}}}',variables:{id:malId}})}),
  kitsu(),
  get('https://api.ani.zip/mappings?mal_id='+malId,{},3600,4000000)
 ]);
 const media=obj(obj(obj(anilist).data).Media);
 return mergeAniZip(mergeEpisodeDetails(jikan,media.idMal===malId?anilist:null,page,max,k),zip,malId,page,aired);
}

/** AniZip provides explicit episode keys; reject mismatched MAL mappings. */
export function mergeAniZip(existing:EpisodeDetails[],raw:unknown,malId:number,page:number,aired:number):EpisodeDetails[]{
 const root=obj(raw);if(validMalId(obj(root.mappings).mal_id)!==malId)return existing;
 const {min,max}=bounds(page,aired),result=new Map(existing.map(e=>[e.number,e]));
 for(const [key,value] of Object.entries(obj(root.episodes))){
  if(!/^[1-9]\d{0,5}$/.test(key))continue;
  const number=Number(key);if(number<min||number>max)continue;
  const row=obj(value),names=obj(row.title),ru=title(names.ru),name=ru||title(names.en)||title(names['x-jat'])||title(names.ja),thumbnail=image(row.image);
  const prev=result.get(number)??{number};
  if(ru||name||thumbnail)result.set(number,{...prev,...(ru||(!prev.title&&name)?{title:ru||name}:{}),...(!prev.thumbnail&&thumbnail?{thumbnail}:{})});
 }
 return [...result.values()].sort((a,b)=>a.number-b.number);
}
