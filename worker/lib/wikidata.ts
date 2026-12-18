import type { EncyclopediaFact, EncyclopediaResult, FactKind } from '../../shared/encyclopedia';
const empty=(state:EncyclopediaResult['state']):EncyclopediaResult=>({state,workId:null,facts:[]});
const id=(v:unknown)=>typeof v==='string'?v.match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/)?.[1]??null:null;
const kinds=new Set<FactKind>(['character','voice','director','production']);
const label=(v:unknown)=>typeof v==='string'&&v.trim()&&!/^Q\d+$/.test(v)?v.trim().slice(0,180):null;
function value(r:Record<string,unknown>,k:string):unknown {const x=r[k];return x&&typeof x==='object'?(x as Record<string,unknown>).value:undefined;}
/** Exact work ID, not title matching; no inferred voices or descriptions. */
export function parseEncyclopedia(payload:unknown):EncyclopediaResult {
  const rows=(payload as {results?:{bindings?:unknown}}|null)?.results?.bindings;
  if(!Array.isArray(rows))return empty('unavailable');
  const works=new Set<string>(),facts=new Map<string,EncyclopediaFact>();
  for(const raw of rows.slice(0,120)){
    if(!raw||typeof raw!=='object')continue;
    const r=raw as Record<string,unknown>,work=id(value(r,'work'));
    if(!work)continue;
    works.add(work);
    if(value(r,'ambiguous')==='true')return empty('ambiguous');
    const kind=value(r,'kind') as FactKind, item=id(value(r,'item')), name=label(value(r,'itemLabel'));
    if(!item||!name||!kinds.has(kind))continue;
    const roleId=id(value(r,'role')),roleName=label(value(r,'roleLabel'));
    const role=kind==='voice'&&roleId&&roleName?{id:roleId,name:roleName}:undefined;
    const key=kind+':'+item+':'+(role?.id??'');
    facts.set(key,{id:item,name,kind,...(role?{role}:{})});
  }
  if(works.size>1)return empty('ambiguous');
  if(!works.size)return empty('no_data');
  return {state:facts.size?'available':'no_data',workId:[...works][0],facts:[...facts.values()].sort((a,b)=>a.kind.localeCompare(b.kind)||a.name.localeCompare(b.name,'ru'))};
}
export function encyclopediaQuery(malId:number):string|null {
  if(!Number.isSafeInteger(malId)||malId<1||malId>1000000000)return null;
  return `SELECT DISTINCT ?work ?ambiguous ?kind ?item ?itemLabel ?role ?roleLabel WHERE {
    ?work wdt:P4086 "${malId}" .
    BIND(EXISTS { ?other wdt:P4086 "${malId}" . FILTER(?other != ?work) } AS ?ambiguous)
    OPTIONAL {
      { ?work wdt:P674 ?item . BIND("character" AS ?kind) }
      UNION { ?work p:P725 ?statement . ?statement ps:P725 ?item . ?statement wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank) OPTIONAL { ?statement pq:P453 ?role } BIND("voice" AS ?kind) }
      UNION { ?work wdt:P57 ?item . BIND("director" AS ?kind) }
      UNION { ?work wdt:P272 ?item . BIND("production" AS ?kind) }
    }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "ru,en,ja" . }
  } ORDER BY ?work ?kind ?item LIMIT 120`;
}
const inFlight=new Map<number,Promise<EncyclopediaResult>>();
let retryAfter=0;
export async function loadEncyclopedia(malId:number):Promise<EncyclopediaResult>{
  const query=encyclopediaQuery(malId);
  if(!query)return empty('no_data');
  const cache=(globalThis as any).caches?.default as Cache|undefined;
  const key=new Request('https://nyani.uk/__meta-cache/wikidata-v1/'+malId);
  try{const cached=await cache?.match(key);if(cached)return await cached.json() as EncyclopediaResult;}catch{/* cache optional */}
  const existing=inFlight.get(malId);if(existing)return existing;
  if(Date.now()<retryAfter||inFlight.size>=3)return empty('unavailable');
  const task=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
    try{
      const url=new URL('https://query.wikidata.org/sparql');
      url.searchParams.set('query',query);url.searchParams.set('format','json');
      const res=await fetch(url,{signal:controller.signal,headers:{accept:'application/sparql-results+json','user-agent':'NyaAnime/1.0 (https://nyani.uk/)'}});
      if(!res.ok){if(res.status===429||res.status===503)retryAfter=Date.now()+60000;return empty('unavailable');}
      const result=parseEncyclopedia(await res.json());
      if(result.state!=='unavailable'){try{await cache?.put(key,new Response(JSON.stringify(result),{headers:{'content-type':'application/json','cache-control':'public, max-age=86400'}}));}catch{/* cache optional */}}
      return result;
    }catch{return empty('unavailable');}finally{clearTimeout(timer);}
  })();
  inFlight.set(malId,task);
  try{return await task;}finally{inFlight.delete(malId);}
}
