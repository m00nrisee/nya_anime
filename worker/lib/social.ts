import type { PublicTopItem,SocialSettings,SocialStats,TasteComparison } from '../../shared/social';
const obj=(v:unknown):Record<string,unknown>|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
export function publicText(value:unknown,max:number):string|null{
 if(typeof value!=='string')return null;
 const s=value.trim();
 return s.length>0&&s.length<=max&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s)?s:null;
}
export function publicHandle(value:unknown):string|null{
 if(typeof value!=='string')return null;
 const s=value.trim().toLowerCase();return /^[a-z0-9][a-z0-9_-]{2,23}$/.test(s)?s:null;
}
export function parseSocialSettings(v:unknown):Omit<SocialSettings,'moderated'>|null{
 const r=obj(v);if(!r)return null;
 const handle=publicHandle(r.handle),displayName=publicText(r.displayName,40);
 if(!handle||!displayName||typeof r.enabled!=='boolean'||typeof r.showStats!=='boolean'||typeof r.compareTaste!=='boolean')return null;
 return {handle,displayName,enabled:r.enabled,showStats:r.showStats,compareTaste:r.compareTaste};
}
function safePoster(v:unknown):string|null{
 if(typeof v!=='string'||v.length>500)return null;
 try{const u=new URL(v.startsWith('//')?'https:'+v:v);return u.protocol==='https:'&&u.hostname==='static.yani.tv'&&!u.port&&!u.username&&!u.password?u.origin+u.pathname:null;}catch{return null;}
}
/** Whitelist the public snapshot. Never copy AI prompts, reasons, private notes, ratings or arbitrary URLs. */
export function publicTopItems(raw:unknown):PublicTopItem[]{
 if(!Array.isArray(raw))return [];
 const out:PublicTopItem[]=[],seen=new Set<number>();
 for(const value of raw.slice(0,100)){
  const r=obj(value);if(!r)continue;
  const id=r.id,title=publicText(r.title,200),url=r.url;
  if(typeof id!=='number'||!Number.isSafeInteger(id)||id<1||seen.has(id)||!title||typeof url!=='string'||! /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(url))continue;
  seen.add(id);out.push({id,url,title,poster:safePoster(r.poster)});
  if(out.length>=50)break;
 }
 return out;
}
export const DISCOVER_PAGE=24;
/** Строка поиска профиля: регистр снимается в JS, т. к. SQLite lower() понимает только ASCII. */
export const searchName=(handle:string,displayName:string)=>(handle+'\n'+displayName).toLowerCase();
export const normalizeQuery=(q:unknown)=>typeof q==='string'?q.trim().toLowerCase().replace(/\s+/g,' ').slice(0,40):'';
export function safeJsonArray(v:unknown):unknown[]{
 try{const x=typeof v==='string'?JSON.parse(v):v;return Array.isArray(x)?x:[];}catch{return [];}
}
export function socialStats(raw:{completed?:number|null;episodes?:number|null;rated?:number|null}|null):SocialStats{
 const clamp=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.floor(v)):0;
 const completed=clamp(raw?.completed),episodes=clamp(raw?.episodes),rated=clamp(raw?.rated);
 const achievements=[...(completed>=1?['Первый завершённый тайтл']:[]),...(completed>=10?['10 завершённых тайтлов']:[]),...(completed>=50?['50 завершённых тайтлов']:[]),...(completed>=100?['100 завершённых тайтлов']:[]),...(episodes>=100?['100 серий в трекере']:[]),...(episodes>=1000?['1000 серий в трекере']:[]),...(rated>=10?['10 личных оценок']:[])];
 return {completed,episodes,rated,achievements};
}
export function compareTaste(rows:readonly {mine:number;theirs:number}[]):TasteComparison{
 const valid=rows.filter(r=>Number.isInteger(r.mine)&&Number.isInteger(r.theirs)&&r.mine>=1&&r.mine<=10&&r.theirs>=1&&r.theirs<=10);
 if(valid.length<10)return {state:'insufficient'};
 const diff=valid.reduce((n,r)=>n+Math.abs(r.mine-r.theirs),0)/valid.length;
 return {state:'available',band:diff<=1.5?'high':diff<=3?'medium':'low',shared:valid.length<20?'10–19':valid.length<50?'20–49':'50+'};
}
