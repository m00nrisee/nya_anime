import {describe,it,expect,vi} from 'vitest';
import {applyRussianTitles,missingRussianTitles,isRussianEpisodeTitle,localizeEpisodeTitles} from './episodeRussian';
import type {Env} from '../env';

const episodes=[{number:1,title:'The First Journey',thumbnail:'https://img.example/1.jpg'},{number:2,title:'Своё название'},{number:3,thumbnail:'https://img.example/3.jpg'}];
describe('Russian episode names',()=>{
 it('selects only real foreign titles and keeps existing Russian names',()=>{
  expect(missingRussianTitles(episodes)).toEqual([{number:1,title:'The First Journey'}]);
  expect(applyRussianTitles(episodes,{response:'{"titles":{"1":"Первое путешествие","2":"Другое","3":"Выдумка","99":"Лишняя"}}'})).toEqual([{...episodes[0],title:'Первое путешествие'},episodes[1],episodes[2]]);
 });
 it('rejects malformed translations and generic episode numbers',()=>{
  expect(isRussianEpisodeTitle('Серия 1')).toBe(false);
  expect(applyRussianTitles(episodes,{titles:{'1':'Episode 1'}})).toEqual(episodes);
  expect(applyRussianTitles(episodes,'invalid')).toEqual(episodes);
 });
 it('reserves both quotas before invoking AI, falls back on quota exhaustion',async()=>{
  const run=vi.fn(async()=>({response:{titles:{'1':'Первое путешествие'}}}));
  const reserve=vi.fn(async()=>({meta:{changes:1}}));
  const prepare=vi.fn(()=>({bind:()=>({run:reserve})}));
  const env={AI:{run},DB:{prepare}} as unknown as Env;
  expect((await localizeEpisodeTitles(env,episodes))[0].title).toBe('Первое путешествие');
  expect(reserve).toHaveBeenCalledTimes(2);expect(run).toHaveBeenCalledTimes(1);
  reserve.mockResolvedValueOnce({meta:{changes:0}});
  expect(await localizeEpisodeTitles(env,episodes)).toEqual(episodes);
  expect(run).toHaveBeenCalledTimes(1);
 });
});
