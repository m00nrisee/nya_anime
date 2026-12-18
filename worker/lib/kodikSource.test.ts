import {describe,it,expect} from 'vitest';
import {selectKodikSource,parsePreviewOrigins,authorizedTitle} from './kodikSource';
const origin='https://player.example.test',ctx={animeId:111,shikimoriId:20,aired:2,kind:'serial' as const,country:'UZ'};
const link=origin+'/seria/9/abc123/720p',row={type:'anime-serial',shikimori_id:'20',camrip:false,translation:{id:7,title:'Studio',type:'voice'},blocked_countries:[],blocked_seasons:{},seasons:{1:{episodes:{1:link}}}};
const choose=(rows:unknown[],origins=[origin],ep=1,track='7')=>selectKodikSource({total:rows.length,results:rows},ctx,ep,track,origins);
const withLink=(url:string)=>({...row,seasons:{1:{episodes:{1:url}}}});
describe('explicit official iframe selection',()=>{
 it('requires exact authorized title list and exact HTTPS origins',()=>{expect(authorizedTitle('20,21',20)).toBe(true);expect(authorizedTitle('*',20)).toBe(false);expect(parsePreviewOrigins(origin)).toEqual([origin]);expect(parsePreviewOrigins(origin+'/path')).toEqual([]);expect(parsePreviewOrigins('*')).toEqual([]);});
 it('selects exact episode and track with no additional raw properties',()=>expect(choose([row])).toEqual({state:'available',animeId:111,episode:1,season:1,trackId:'7',url:link,origin}));
 it('refuses wrong ID, episode, track, origin and blocked entries',()=>{expect(choose([{...row,shikimori_id:'21'}]).state).toBe('unavailable');expect(choose([row],[origin],2).state).toBe('unavailable');expect(choose([row],[origin],1,'8').state).toBe('unavailable');expect(choose([row],[]).state).toBe('unavailable');expect(choose([{...row,blocked_countries:['UZ']}]).state).toBe('unavailable');expect(choose([{...row,blocked_seasons:{1:['1']}}]).state).toBe('unavailable');});
 it('rejects arbitrary URL, credentials, query, and nested path',()=>{for(const bad of ['https://evil.test/seria/9/abc123/720p',link+'?token=secret',link+'#x','https://x@player.example.test/seria/9/abc123/720p',origin+'/serial/9/abc123/720p'])expect(choose([withLink(bad)]).state).toBe('unavailable');});
 it('normalizes legacy link only on exact configured host',()=>expect(choose([withLink(link.replace('https:','http:'))])).toMatchObject({url:link}));
 it('rejects conflicting data, not a random selection',()=>expect(choose([row,withLink(link.replace('/9/','/10/'))]).state).toBe('unavailable'));
});
