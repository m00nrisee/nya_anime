import type {EpisodeDetails} from '../../shared/playback';
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const title=(v:unknown)=>typeof v==='string'&&v.trim()&&v.length<=300?v.trim():undefined;
const image=(v:unknown)=>{if(typeof v!=='string'||v.length>2048)return undefined;try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:undefined;}catch{return undefined;}};
export function mergeEpisodeDetails(jikan:unknown,anilist:unknown,page:number,aired:number):EpisodeDetails[]{
 const min=(page-1)*100+1,max=Math.min(page*100,aired);const result=new Map<number,EpisodeDetails>();
 const data=obj(jikan).data;
 if(Array.isArray(data))for(const raw of data){const row=obj(raw),ep=row.mal_id;if(typeof ep!=='number'||!Number.isInteger(ep)||ep<min||ep>max)continue;const name=title(row.title)||title(row.title_romanji);if(name)result.set(ep,{number:ep,title:name});}
 const media=obj(obj(obj(anilist).data).Media);
 if(Array.isArray(media.streamingEpisodes))for(const raw of media.streamingEpisodes){
  const row=obj(raw),name=title(row.title);const match=name?.match(/^Episode\s+(\d{1,6})(?:\s*[-:–—]\s*(.+))?$/i);if(!match)continue;
  const ep=Number(match[1]);if(ep<min||ep>max)continue;const prev=result.get(ep)??{number:ep};
  const thumb=image(row.thumbnail),episodeTitle=title(match[2]);result.set(ep,{...prev,...(!prev.title&&episodeTitle?{title:episodeTitle}:{}),...(!prev.thumbnail&&thumb?{thumbnail:thumb}:{})});
 }
 return [...result.values()].sort((a,b)=>a.number-b.number);
}
export async function lookupEpisodeDetails(malId:number,page:number,aired:number,fetcher:typeof fetch=fetch){
 if(!Number.isSafeInteger(malId)||malId<1)return [];
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 const get=async(url:string,init:RequestInit={})=>{try{const res=await fetcher(url,{...init,signal:controller.signal,redirect:'manual',headers:{accept:'application/json',...init.headers}});if(!res.ok)return null;const raw=await res.text();return raw.length<=1000000?JSON.parse(raw):null;}catch{return null;}};
 try{const [jikan,anilist]=await Promise.all([get('https://api.jikan.moe/v4/anime/'+malId+'/episodes?page='+page),get('https://graphql.anilist.co',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({query:'query($id:Int){Media(idMal:$id,type:ANIME){idMal streamingEpisodes{title thumbnail}}}',variables:{id:malId}})})]);const media=obj(obj(obj(anilist).data).Media);return mergeEpisodeDetails(jikan,media.idMal===malId?anilist:null,page,aired);}finally{clearTimeout(timer);}
}
