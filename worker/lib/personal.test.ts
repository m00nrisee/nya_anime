import { describe,expect,it } from 'vitest';
import type { AnimeCard } from '../../shared/types';
import { rankPersonal,summarizeYear,yearBounds,type WrappedRow } from './personal';
const card=(id:number,genres:string[],rating=8):AnimeCard=>({id,url:'a'+id,title:'A'+id,poster:null,year:2020,kind:'TV',kindAlias:'tv',status:null,statusAlias:'released',rating,genres,episodes:{count:12,aired:12,next:null,prev:null}});
const row=(anime_id:number,episode:number,day='2026-01-01',minutes=24):WrappedRow=>({anime_id,episode,day,minutes,title:'A'+anime_id,url:'a'+anime_id,poster:null,score:9,genres:'["Драма","Сёнэн"]'});
describe('personal recommendations',()=>{
 it('ranks matching genres first, excludes tracked and duplicates',()=>{
 const a=rankPersonal([card(1,['Драма'],7),card(2,['Экшен'],9),card(1,['Драма']),card(3,['Драма'])],new Set([3]),new Map([['Драма',3]]));
 expect(a.map(r=>r.anime.id)).toEqual([1,2]);expect(a[0].reason).toContain('Драма');
 });
 it('excludes banned genres, unaired and announcements',()=>{
 expect(rankPersonal([card(1,['Хентай']),{...card(2,[]),episodes:null},{...card(3,[]),statusAlias:'announcement'},card(4,[])],new Set(),new Map()).map(r=>r.anime.id)).toEqual([4]);
 });
 it('supports anonymous taste without inventing favorite genres',()=>expect(rankPersonal([card(1,[])],new Set(),new Map())[0].reason).toBe('Высокий рейтинг в каталоге'));
});
describe('year summary',()=>{
 it('uses Tashkent calendar boundaries',()=>expect(new Date(yearBounds(2026).start*1000).toISOString()).toBe('2025-12-31T19:00:00.000Z'));
 it('aggregates distinct episodes, time, days, genres, titles',()=>{
 const x=summarizeYear(2026,[row(1,1),row(1,1,'2026-02-01'),row(1,2),row(2,1,'2026-03-05',50)],1);
 expect([x.episodes,x.minutes,x.titles,x.completed,x.activeDays]).toEqual([3,98,2,1,2]);
 expect(x.months[0].episodes).toBe(2);expect(x.months[2].minutes).toBe(50);
 expect(x.genres).toEqual([{name:'Драма',count:2}]);expect(x.favorite?.animeId).toBe(1);
 });
 it('handles empty history without false skips or scores',()=>expect(summarizeYear(2026,[],0)).toMatchObject({episodes:0,minutes:0,skippedFillers:null,averageScore:null,favorite:null}));
 it('does not mix years and tolerates missing metadata',()=>expect(summarizeYear(2026,[row(1,1,'2025-12-31'),{...row(2,1),genres:'bad',score:null,title:null,url:null}],0)).toMatchObject({episodes:1,genres:[],favorite:null}));
});
