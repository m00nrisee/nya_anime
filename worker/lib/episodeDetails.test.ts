import {describe,it,expect} from 'vitest';
import {mergeEpisodeDetails} from './episodeDetails';
describe('episode cards metadata',()=>{
 it('combines exact numbers and excludes wrong pages, unsafe images and unnumbered titles',()=>{
 const j={data:[{mal_id:1,title:'First'},{mal_id:101,title:'Next page'},{mal_id:3,title:'Third'}]};
 const a={data:{Media:{streamingEpisodes:[{title:'Episode 1 - Other',thumbnail:'https://img.example/1.jpg'},{title:'Episode 2 - Second',thumbnail:'http://img.example/2.jpg'},{title:'Unnumbered',thumbnail:'https://img.example/3.jpg'},{title:'Episode 4',thumbnail:'javascript:bad'}]}}};
 expect(mergeEpisodeDetails(j,a,1,3)).toEqual([{number:1,title:'First',thumbnail:'https://img.example/1.jpg'},{number:2,title:'Second'},{number:3,title:'Third'}]);
 expect(mergeEpisodeDetails(j,a,2,105)).toEqual([{number:101,title:'Next page'}]);
 });
 it('does not fabricate metadata on outages',()=>expect(mergeEpisodeDetails(null,null,1,220)).toEqual([]));
});
