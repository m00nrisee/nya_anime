import {describe,expect,it} from 'vitest';
import {storyTerms,mergeStoryResults} from './storySearch';
import type {AnimeCard} from '../../shared/types';
describe('story search',()=>{
 it('accepts only bounded JSON title suggestions',()=>expect(storyTerms('{"titles":["One Piece","one piece",7,"https://evil.invalid","Naruto","Frieren","extra"]}')).toEqual(['One Piece','Naruto','Frieren']));
 it('does not use malformed prose or unbounded response',()=>{expect(storyTerms('might be Naruto')).toEqual([]);expect(storyTerms('x'.repeat(5000))).toEqual([]);});
 it('deduplicates and filters catalog cards',()=>{const a:AnimeCard={id:1,title:'A',url:'a',genres:[],poster:null,year:null,kind:null,kindAlias:null,status:null,statusAlias:null,rating:null,episodes:null};expect(mergeStoryResults([[a,{...a,id:2,genres:['Хентай']}],[a,{...a,id:3,title:'B'}]])).toEqual([a,{...a,id:3,title:'B'}]);});
});
