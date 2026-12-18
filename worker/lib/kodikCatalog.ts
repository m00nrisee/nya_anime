import type { PlaybackCatalog, PlaybackTrack } from '../../shared/playback';
import { validatePlaybackCatalog } from '../../shared/playbackCatalog';

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const integer=(v:unknown):number|null=>{
 const n=typeof v==='string'&&/^\d{1,10}$/.test(v)?Number(v):v;
 return typeof n==='number'&&Number.isSafeInteger(n)&&n>0&&n<=1_000_000_000?n:null;
};
const label=(v:unknown)=>typeof v==='string'&&v.trim()&&v.trim().length<=120&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
export interface CatalogContext {animeId:number;shikimoriId:number;aired:number;kind:'serial'|'movie';country:string;season?:number}
const unavailable=(reason:'title_not_available'|'provider_unavailable'):PlaybackCatalog=>({state:'unavailable',reason});
/** Official /search response, using one exact external ID. No URLs, screenshots, tokens or provider raw data leave this adapter.
 * Country is a verified viewer country, not the Worker region. A malformed restriction is not treated as permission.
 */
export function normalizeKodikCatalog(raw:unknown,ctx:CatalogContext):PlaybackCatalog{
 if(!integer(ctx.animeId)||!integer(ctx.shikimoriId)||!integer(ctx.aired)||ctx.aired>100000||!['serial','movie'].includes(ctx.kind)||(! /^[A-Z]{2}$/.test(ctx.country)||['XX','ZZ'].includes(ctx.country))||ctx.season!==undefined&&!integer(ctx.season))return unavailable('provider_unavailable');
 const root=obj(raw);
 if(!root||!Array.isArray(root.results)||root.results.length>100||typeof root.total!=='number'||!Number.isSafeInteger(root.total)||root.total!==root.results.length)return unavailable('provider_unavailable');
 const tracksByEp=new Map<number,Map<string,PlaybackTrack>>();
 const identifiedSeasons=new Set<number>();
 for(const v of root.results){
  const r=obj(v);
  if(!r||integer(r.shikimori_id)!==ctx.shikimoriId||r.type!==(ctx.kind==='movie'?'anime':'anime-serial'))continue;
  if(!Array.isArray(r.blocked_countries)||r.blocked_countries.some(c=>typeof c!=='string'||! /^[A-Z]{2}$/.test(c))||r.blocked_countries.includes(ctx.country))continue;
  const tr=obj(r.translation),id=integer(tr?.id),name=label(tr?.title);
  if(!id||!name||(tr?.type!=='voice'&&tr?.type!=='subtitles'))continue;
  const track:PlaybackTrack={id:String(id),label:name,kind:tr.type==='voice'?'dub':'sub'};
  const add=(ep:number)=>{
   if(ep>ctx.aired)return;
   const list=tracksByEp.get(ep)??new Map<string,PlaybackTrack>();
   if(!list.has(track.id))list.set(track.id,track);
   tracksByEp.set(ep,list);
  };
  if(ctx.kind==='movie'){if(ctx.aired===1)add(1);continue;}
  const seasons=obj(r.seasons),blocks=obj(r.blocked_seasons);
  if(!seasons||!blocks||r.blocked_seasons==='all')continue;
  const positive=Object.keys(seasons).map(integer).filter((s):s is number=>s!==null);
  if(!positive.length)continue;
  if(ctx.season===undefined&&positive.length!==1)return unavailable('provider_unavailable');
  const season=ctx.season??positive[0];if(!positive.includes(season))continue;
  identifiedSeasons.add(season);
  if(identifiedSeasons.size>1)return unavailable('provider_unavailable');
  const block=blocks[String(season)];
  if(block==='all')continue;
  if(block!==undefined&&(!Array.isArray(block)||block.some(b=>integer(b)===null)))continue;
  const excluded=new Set(Array.isArray(block)?block.map(integer):[]);
  const episodes=obj(obj(seasons[String(season)])?.episodes);
  if(!episodes||Object.keys(episodes).length>100000)continue;
  for(const [key,value] of Object.entries(episodes)){
   const ep=integer(key);
   // Existence of a nonempty documented episode entry is required; its link is never used here.
   if(ep!==null&&!excluded.has(ep)&&((typeof value==='string'&&value.trim().length>0)||(typeof obj(value)?.link==='string'&&String(obj(value)?.link).trim().length>0)))add(ep);
  }
 }
 if(!tracksByEp.size)return unavailable('title_not_available');
 const episodes=[...tracksByEp].map(([number,tracks])=>({number,tracks:[...tracks.values()]}));
 return validatePlaybackCatalog({state:'available',animeId:ctx.animeId,episodes},ctx.animeId,ctx.aired)??unavailable('provider_unavailable');
}
