/** The model only suggests search terms. Titles displayed to the user must come from the catalog. */
import type { AnimeCard } from '../../shared/types';
export function storyTerms(raw:string):string[]{
  if(typeof raw!=='string'||raw.length>4000)return [];
  const fenced=raw.trim().match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i);
  try{
    const x=JSON.parse(fenced?.[1]??raw);
    if(!x||!Array.isArray(x.titles))return [];
    const out:string[]=[],seen=new Set<string>();
    for(const t of x.titles){
      if(typeof t!=='string')continue;
      const title=t.trim();
      if(title.length<2||title.length>80||/[\r\n\x00-\x1f]/.test(title)||/https?:\/\//i.test(title))continue;
      const key=title.toLowerCase();
      if(!seen.has(key)){seen.add(key);out.push(title);}
      if(out.length>=3)break;
    }
    return out;
  }catch{return [];}
}
export function mergeStoryResults(groups:readonly (readonly AnimeCard[])[]):AnimeCard[]{
 const found=new Map<number,AnimeCard>();
 for(const group of groups)for(const card of group){
   if(!card.id||!card.title||!card.url||card.genres.some(g=>g==='Эротика'||g==='Хентай'))continue;
   if(!found.has(card.id))found.set(card.id,card);
 }
 return [...found.values()].slice(0,12);
}
