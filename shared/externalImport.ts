import type { AnimeFull,Status } from './types';
export type ImportSource='mal'|'shikimori'|'anilist';
export interface ImportRow {source:ImportSource;externalId:number;title:string;status:Status;episode:number;score:number|null}
export interface ImportRequest extends ImportRow {animeId:number}
const record=(v:unknown):Record<string,unknown>|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
function int(v:unknown,min:number,max:number):number|null {
  const n=typeof v==='string'&&/^\d+$/.test(v.trim())?Number(v):v;
  return typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max?n:null;
}
const statusMap:Record<string,Status>={'1':'watching','2':'completed','3':'paused','4':'dropped','6':'planned',watching:'watching',current:'watching',rewatching:'watching',repeating:'watching',completed:'completed','on-hold':'paused','on_hold':'paused',paused:'paused',dropped:'dropped','plan to watch':'planned',planned:'planned',planning:'planned'};
function row(source:ImportSource,externalId:unknown,title:unknown,status:unknown,episode:unknown,score:unknown):ImportRow|null{
  const id=int(externalId,1,1000000000),ep=int(episode,0,100000),name=typeof title==='string'?title.trim().slice(0,300):'';
  const st=(typeof status==='string'||typeof status==='number')?statusMap[String(status).trim().toLowerCase()]:undefined;
  if(id===null||ep===null||!name||!st||!Object.values(statusMap).includes(st))return null;
  return {source,externalId:id,title:name,status:st,episode:ep,score:int(score,1,10)};
}
export function normalizeMal(r:Record<string,unknown>):ImportRow|null{
  return row('mal',r.series_animedb_id,r.series_title,r.my_status,r.my_watched_episodes,r.my_score);
}
export function normalizeShikimori(v:unknown):ImportRow|null{
  const r=record(v);if(!r||r.target_type!=='Anime')return null;
  return row('shikimori',r.target_id,r.target_title_ru||r.target_title,r.status,r.episodes,r.score);
}
export function normalizeAniList(v:unknown,scoreFormat:unknown):ImportRow|null{
  const r=record(v),media=record(r?.media),title=record(media?.title);
  if(!r||!media||media.type!=='ANIME'||!title)return null;
  return row('anilist',media.idMal,title.romaji||title.english||title.native,r.status,r.progress,scoreFormat==='POINT_10'?r.score:null);
}
export function dedupeImport(rows:readonly (ImportRow|null)[]){
  const map=new Map<string,ImportRow>(),conflicts=new Set<string>();let invalid=0;
  for(const r of rows){
    if(!r){invalid++;continue;}
    const key=r.source+':'+r.externalId,old=map.get(key);
    if(old&&(old.status!==r.status||old.episode!==r.episode||old.score!==r.score)){conflicts.add(key);continue;}
    if(!old)map.set(key,r);
  }
  for(const key of conflicts)map.delete(key);
  return {items:[...map.values()],ignored:rows.length-map.size,invalid,conflicts:conflicts.size};
}
export function validateImportRequest(v:unknown):ImportRequest|null{
  const r=record(v);if(!r||!['mal','shikimori','anilist'].includes(String(r.source)))return null;
  const item=row(r.source as ImportSource,r.externalId,r.title,r.status,r.episode,r.score),animeId=int(r.animeId,1,1000000000);
  if(!item||animeId===null||item.status!==r.status||item.externalId!==r.externalId||item.episode!==r.episode||item.score!==r.score)return null;
  return {...item,animeId};
}
export function importMismatch(item:ImportRequest,anime:AnimeFull):string|null{
  const external=item.source==='shikimori'?anime.shikimoriId:anime.malId;
  if(anime.id!==item.animeId||int(external,1,1000000000)!==item.externalId)return 'Внешний ID не совпадает. Выбери правильный сезон или версию.';
  const count=anime.episodes?.count??0, aired=anime.episodes?.aired??0;
  if(count>0&&item.episode>count||aired>0&&item.episode>aired)return 'В файле больше серий, чем доступно для этого тайтла.';
  if(item.status==='completed'&&((count>0&&item.episode!==count)||(aired>0&&count>aired)||item.episode===0))return 'Статус «Просмотрено» не соответствует числу серий. Проверь данные файла.';
  return null;
}
