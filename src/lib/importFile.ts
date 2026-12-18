import { dedupeImport,normalizeAniList,normalizeMal,normalizeShikimori,type ImportRow } from '../../shared/externalImport';
const MAX_BYTES=8*1024*1024,MAX_ROWS=3000;
async function readFile(file:File):Promise<string>{
  if(file.size>MAX_BYTES)throw new Error('Файл больше 8 МБ');
  const stream=file.name.toLowerCase().endsWith('.gz')?file.stream().pipeThrough(new DecompressionStream('gzip')):file.stream();
  const reader=stream.getReader(),decoder=new TextDecoder();let size=0,out='';
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw new Error('Распакованный файл больше 8 МБ');}out+=decoder.decode(value,{stream:true});}return out+decoder.decode();}
  finally{reader.releaseLock();}
}
export async function parseListFile(file:File){
  const raw=(await readFile(file)).trim();let rows:(ImportRow|null)[],format:string;
  if(raw.startsWith('<')){
    if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw new Error('XML с DTD или внешними сущностями не поддерживается');
    const doc=new DOMParser().parseFromString(raw,'application/xml');
    if(doc.querySelector('parsererror')||doc.documentElement.localName!=='myanimelist')throw new Error('Не удалось прочитать XML списка MyAnimeList');
    const items=Array.from(doc.documentElement.children).filter(x=>x.localName==='anime');
    if(items.length>MAX_ROWS)throw new Error('Не больше 3000 записей за один файл');
    rows=items.map(x=>normalizeMal(Object.fromEntries(Array.from(x.children).map(y=>[y.localName,y.textContent??'']))));format='MyAnimeList XML';
  }else{
    const json=JSON.parse(raw);
    if(Array.isArray(json)){
      if(json.length>MAX_ROWS)throw new Error('Не больше 3000 записей за один файл');
      rows=json.map(normalizeShikimori);format='Shikimori JSON';
    }else{
      const lists=json?.data?.MediaListCollection?.lists??json?.lists;
      const entries=Array.isArray(lists)?lists.flatMap((x:unknown)=>Array.isArray((x as {entries?:unknown})?.entries)?(x as {entries:unknown[]}).entries:[]):json?.entries;
      if(!Array.isArray(entries))throw new Error('Неизвестный JSON-формат списка');
      if(entries.length>MAX_ROWS)throw new Error('Не больше 3000 записей за один файл');
      const scoreFormat=json?.scoreFormat??json?.data?.Viewer?.mediaListOptions?.scoreFormat;
      rows=entries.map((x:unknown)=>normalizeAniList(x,scoreFormat));format='AniList JSON (MAL ID; оценки только POINT_10)';
    }
  }
  if(!rows.length)throw new Error('В файле нет записей аниме');
  return {...dedupeImport(rows),format,total:rows.length};
}
