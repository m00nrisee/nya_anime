import type { WatchMarker, SkipKind } from './watchNavigation';
export interface EpisodeCredit { episode:number; kind:'played'|SkipKind; seconds:number|null }
const valid=(n:number)=>Number.isSafeInteger(n)&&n>0;
const duration=(n:number|null)=>typeof n==='number'&&Number.isFinite(n)&&n>0?n:null;
/** Credit one explicit forward skip range, never unknown episodes or already credited history. */
export function creditGuideRange(previous:readonly EpisodeCredit[], count:number, watched:number, from:number,to:number,marks:readonly WatchMarker[],seconds:number|null):EpisodeCredit[] {
  if(!valid(count)||!valid(from)||!valid(to)||from>to||to>count)return [...previous];
  const byId=new Map(previous.map(e=>[e.episode,e]));
  const marked=new Map<number,SkipKind>();const conflicts=new Set<number>();
  for(const m of marks) {
    if(!valid(m.ep)||!(m.kind==='filler'||m.kind==='recap'))continue;
    if(marked.has(m.ep)&&marked.get(m.ep)!==m.kind)conflicts.add(m.ep);
    marked.set(m.ep,m.kind);
  }
  for(let ep=Math.max(from,watched+1);ep<=to;ep++){
    const kind=marked.get(ep);
    if(kind&&!conflicts.has(ep)&&!byId.has(ep))byId.set(ep,{episode:ep,kind,seconds:duration(seconds)});
  }
  return [...byId.values()].sort((a,b)=>a.episode-b.episode);
}
/** Actual completion replaces a prior skip; the episode is still counted only once. */
export function creditCompleted(previous:readonly EpisodeCredit[],episode:number,watched:number,seconds:number):EpisodeCredit[]{
  if(!valid(episode)||episode<=watched||duration(seconds)===null)return [...previous];
  const old=previous.find(x=>x.episode===episode);
  if(old?.kind==='played')return [...previous];
  return [...previous.filter(x=>x.episode!==episode),{episode,kind:'played' as const,seconds}].sort((a,b)=>a.episode-b.episode);
}
export function summarizeCredits(credits:readonly EpisodeCredit[]){
  return {episodes:credits.length,seconds:credits.reduce((sum,e)=>sum+(e.seconds??0),0),unknownDuration:credits.filter(e=>e.seconds===null).length,fillers:credits.filter(e=>e.kind==='filler').length,recaps:credits.filter(e=>e.kind==='recap').length};
}
