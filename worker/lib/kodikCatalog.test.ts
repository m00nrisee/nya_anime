import {describe,it,expect} from 'vitest';
import {normalizeKodikCatalog} from './kodikCatalog';
const ctx={animeId:111,shikimoriId:20,aired:2,kind:'serial' as const,country:'UZ'};
const row={type:'anime-serial',shikimori_id:'20',translation:{id:7,title:'Test studio',type:'voice'},blocked_countries:[],blocked_seasons:{},link:'https://example.invalid/secret',token:'must-not-copy',seasons:{1:{episodes:{1:'link',2:'link',3:'future'}},0:{episodes:{1:'special'}}}};
const parse=(rows:unknown[],c=ctx)=>normalizeKodikCatalog({total:rows.length,results:rows},c);
describe('Kodik catalog contract',()=>{
 it('uses exact external ID and strips all links and secrets',()=>expect(parse([row,{...row,shikimori_id:'21'}])).toEqual({state:'available',animeId:111,episodes:[1,2].map(number=>({number,tracks:[{id:'7',label:'Test studio',kind:'dub'}]}))}));
 it('honors country and season restrictions',()=>{expect(parse([{...row,blocked_countries:['UZ']}]).state).toBe('unavailable');expect(parse([{...row,blocked_seasons:'all'}]).state).toBe('unavailable');expect(parse([{...row,blocked_seasons:{1:'all'}}]).state).toBe('unavailable');expect(parse([{...row,blocked_seasons:{1:['1']}}])).toMatchObject({state:'available',episodes:[{number:2}]});});
 it('rejects missing or malformed restrictions',()=>{expect(parse([{...row,blocked_countries:null}]).state).toBe('unavailable');expect(parse([{...row,blocked_seasons:{1:['bad']}}]).state).toBe('unavailable');});
 it('does not guess among multiple regular seasons',()=>expect(parse([{...row,seasons:{...row.seasons,2:row.seasons[1]}}]).state).toBe('unavailable'));
 it('does not treat specials as main episodes',()=>expect(parse([{...row,seasons:{0:row.seasons[0]}}]).state).toBe('unavailable'));
 it('combines distinct translation IDs and deduplicates',()=>expect(parse([row,row,{...row,translation:{id:8,title:'Subs',type:'subtitles'}}])).toMatchObject({episodes:[{number:1,tracks:[{id:'7'},{id:'8',kind:'sub'}]},{number:2}]}));
 it('rejects truncated or malformed responses',()=>{expect(normalizeKodikCatalog({total:2,results:[row]},ctx)).toMatchObject({state:'unavailable',reason:'provider_unavailable'});expect(normalizeKodikCatalog({},ctx).state).toBe('unavailable');});
});
