import {describe,it,expect} from 'vitest';
import {mergeAniZip,mergeEpisodeDetails,exactKitsuAnime,lookupEpisodeDetails,validMalId} from './episodeDetails';
describe('episode cards metadata',()=>{
 it('combines exact numbers and excludes wrong pages, unsafe images and unnumbered titles',()=>{
 const j={data:[{mal_id:1,title:'First'},{mal_id:101,title:'Next page'},{mal_id:3,title:'Third'}]};
 const a={data:{Media:{streamingEpisodes:[{title:'Episode 1 - Other',thumbnail:'https://img.example/1.jpg'},{title:'Episode 2 - Second',thumbnail:'http://img.example/2.jpg'},{title:'Unnumbered',thumbnail:'https://img.example/3.jpg'},{title:'Episode 4',thumbnail:'javascript:bad'}]}}};
 expect(mergeEpisodeDetails(j,a,1,3)).toEqual([{number:1,title:'First',thumbnail:'https://img.example/1.jpg'},{number:2,title:'Second'},{number:3,title:'Third'}]);
 expect(mergeEpisodeDetails(j,a,6,105)).toEqual([{number:101,title:'Next page'}]);
 });
 it('does not fabricate metadata on outages',()=>expect(mergeEpisodeDetails(null,null,1,220)).toEqual([]));
});

describe('metadata fallback',()=>{
 const mapping=(id:string,mal='20')=>({attributes:{externalSite:'myanimelist/anime',externalId:mal},relationships:{item:{data:{type:'anime',id}}}});
 it('requires one exact mapping and permits numeric MAL identifiers',()=>{
  expect(exactKitsuAnime({data:[mapping('10'),mapping('11','21')]},20)).toBe('10');
  expect(exactKitsuAnime({data:[mapping('10'),mapping('11')]},20)).toBeNull();
  expect(exactKitsuAnime({data:[mapping('10','21')]},20)).toBeNull();
  expect(validMalId('20')).toBe(20);expect(validMalId('20x')).toBeNull();
 });
 it('uses a real localized name and filters invalid or generic names',()=>{
  const k={data:[{type:'episodes',attributes:{number:1,titles:{ru:'Название',en:'Name'},thumbnail:{original:'https://media.kitsu.io/1.jpg'}}},{type:'episodes',attributes:{number:2,canonicalTitle:'Episode 2'}},{type:'episodes',attributes:{number:3,canonicalTitle:'Three'}},{type:'episodes',attributes:{number:21,canonicalTitle:'Wrong page'}}]};
  expect(mergeEpisodeDetails({data:[{mal_id:1,title:'First'}]},null,1,20,k)).toEqual([{number:1,title:'Название',thumbnail:'https://media.kitsu.io/1.jpg'},{number:3,title:'Three'}]);
 });
 it('returns exact Kitsu episode details even when Jikan and AniList fail',async()=>{
  const fetcher:typeof fetch=async(input)=>{
   const url=new URL(String(input));
   if(url.hostname!=='kitsu.io')return new Response('',{status:503});
   if(url.pathname.endsWith('/mappings'))return Response.json({data:[mapping('10')]});
   expect(url.pathname).toBe('/api/edge/anime/10/episodes');
   expect(url.searchParams.get('page[offset]')).toBe('100');
   return Response.json({data:[{type:'episodes',attributes:{number:101,canonicalTitle:'Actual title'}}]});
  };
  expect(await lookupEpisodeDetails('20',6,220,fetcher)).toEqual([{number:101,title:'Actual title'}]);
 });
});

it('uses exact AniZip mappings and episode numbers only',()=>{
 const raw={mappings:{mal_id:20},episodes:{'1':{title:{en:'First episode'},image:'https://img.example/1.jpg'},'2':{title:{ru:'Вторая серия'}},'S1':{title:{en:'Special'}},'21':{title:{en:'Other page'}}}};
 expect(mergeAniZip([],raw,20,1,220)).toEqual([{number:1,title:'First episode',thumbnail:'https://img.example/1.jpg'},{number:2,title:'Вторая серия'}]);
 expect(mergeAniZip([],raw,21,1,220)).toEqual([]);
});
