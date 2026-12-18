import {describe,expect,it} from 'vitest';
import {dedupeImport,normalizeMal,normalizeShikimori,normalizeAniList,validateImportRequest,importMismatch} from './externalImport';
import type { AnimeFull } from './types';
const raw={series_animedb_id:'20',series_title:'Naruto',my_status:'Completed',my_watched_episodes:'220',my_score:'8'};
const anime={id:111,malId:20,shikimoriId:20,episodes:{count:220,aired:220}} as AnimeFull;
describe('external user list import',()=>{
 it('maps MAL text and numeric statuses and score zero',()=>{expect(normalizeMal(raw)).toEqual({source:'mal',externalId:20,title:'Naruto',status:'completed',episode:220,score:8});expect(normalizeMal({...raw,my_status:'3',my_score:'0'})).toMatchObject({status:'paused',score:null});});
 it('rejects invalid IDs, status and progress',()=>{expect(normalizeMal({...raw,series_animedb_id:'0'})).toBeNull();expect(normalizeMal({...raw,my_status:'constructor'})).toBeNull();expect(normalizeMal({...raw,my_watched_episodes:'-1'})).toBeNull();});
 it('accepts Shikimori anime only',()=>{expect(normalizeShikimori({target_type:'Anime',target_id:20,target_title:'Naruto',status:'on_hold',episodes:20,score:8})).toMatchObject({source:'shikimori',status:'paused',episode:20});expect(normalizeShikimori({target_type:'Manga',target_id:20,target_title:'Naruto',status:'watching',episodes:1})).toBeNull();});
 it('uses AniList MAL ID only and explicit score scale',()=>{const x={media:{type:'ANIME',idMal:20,title:{romaji:'Naruto'}},status:'CURRENT',progress:2,score:8};expect(normalizeAniList(x,'POINT_10')).toMatchObject({source:'anilist',externalId:20,score:8});expect(normalizeAniList(x,'POINT_100')).toMatchObject({score:null});expect(normalizeAniList({...x,media:{...x.media,idMal:null}},'POINT_10')).toBeNull();});
 it('does not pick conflicting duplicates',()=>{const a=normalizeMal(raw)!;expect(dedupeImport([a,a,null]).items).toEqual([a]);expect(dedupeImport([a,{...a,episode:1}])).toMatchObject({items:[],conflicts:1});});
 it('checks exact target ID and progress',()=>{const a=validateImportRequest({...normalizeMal(raw),animeId:111})!;expect(importMismatch(a,anime)).toBeNull();expect(importMismatch(a,{...anime,malId:21})).toContain('ID');expect(importMismatch({...a,episode:221},anime)).toContain('больше');expect(importMismatch({...a,episode:1},anime)).toContain('Просмотрено');});
 it('server rejects wrong types instead of coercing',()=>{expect(validateImportRequest({...normalizeMal(raw),animeId:'111',episode:'220'})).toBeNull();expect(validateImportRequest({...normalizeMal(raw),animeId:111,score:100})).toBeNull();});
});
