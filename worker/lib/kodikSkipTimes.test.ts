import {describe,it,expect,vi} from 'vitest';
import {parseKodikSkipMetadata,lookupPlaybackSkipTimes} from './kodikSkipTimes';
const html=(s:string)=>'<script>playerSettings.skipButton = parseSkipButton("'+s+'", "anime");</script>';
const source={state:'available' as const,animeId:111,episode:220,trackId:'735',season:1,url:'https://kodikplayer.com/seria/123/abc/720p',origin:'https://kodikplayer.com'};
describe('source-specific metadata',()=>{
 it('uses the opening and ending for the actual hosted version',()=>expect(parseKodikSkipMetadata(html('0:30-1:50,20:50-22:30'),1359)).toEqual([{kind:'op',start:30,end:110},{kind:'ed',start:1250,end:1350}]));
 it('rejects ambiguous, conflicting or out-of-range metadata',()=>{
  for(const input of ['0:30-1:50','0:30-1:50,22:55-24:05','0:30-1:50,2:00-3:20','0:30-1:50,20:50-22:30,22:35-22:39'])expect(parseKodikSkipMetadata(html(input),1359)).toEqual([]);
  expect(parseKodikSkipMetadata(html('0:30-1:50,20:50-22:30')+html('0:30-1:50,20:50-22:30'),1359)).toEqual([]);
 });
 it('fetches only the resolved HTTPS embed with no API token or redirects',async()=>{
  const fetcher=vi.fn(async()=>new Response(html('0:30-1:50,20:50-22:30'),{headers:{'content-type':'text/html'}})) as unknown as typeof fetch;
  expect((await lookupPlaybackSkipTimes(source,null,1359,'https://nyani.uk',fetcher)).state).toBe('available');
  expect(String(vi.mocked(fetcher).mock.calls[0][0])).toBe(source.url);
  expect(vi.mocked(fetcher).mock.calls[0][1]).toMatchObject({redirect:'manual',headers:{accept:'text/html',referer:'https://nyani.uk/'}});
 });
});

it('reuses source metadata when client duration varies, while validating ranges against the new duration',async()=>{
 const f=vi.fn(async()=>new Response(html('0:30-1:50,20:50-22:30'),{headers:{'content-type':'text/html'}})) as unknown as typeof fetch;
 const selected={...source,url:'https://kodikplayer.com/seria/124/abc/720p'};
 expect((await lookupPlaybackSkipTimes(selected,null,1359,'https://nyani.uk',f)).state).toBe('available');
 expect((await lookupPlaybackSkipTimes(selected,null,1358,'https://nyani.uk',f)).state).toBe('available');
 expect((await lookupPlaybackSkipTimes(selected,null,1290,'https://nyani.uk',f)).state).toBe('not_found');
 expect(f).toHaveBeenCalledTimes(1);
});

it('uses AniSkip for the same episode and duration when provider has no timing pair',async()=>{
 const selected={...source,url:'https://kodikplayer.com/seria/125/abc/720p'};
 const f=vi.fn(async(input:RequestInfo|URL)=>{
  const url=new URL(String(input));
  if(url.origin===selected.origin)return new Response('<html></html>',{headers:{'content-type':'text/html'}});
  expect(url.origin).toBe('https://api.aniskip.com');
  expect(url.pathname).toBe('/v2/skip-times/55512/220');
  return Response.json({found:true,results:[{skipType:'op',episodeLength:1359,interval:{startTime:30,endTime:110}},{skipType:'ed',episodeLength:1359,interval:{startTime:1250,endTime:1350}}]});
 }) as unknown as typeof fetch;
 expect(await lookupPlaybackSkipTimes(selected,55512,1359,'https://nyani.uk',f)).toEqual({state:'available',duration:1359,segments:[{kind:'op',start:30,end:110},{kind:'ed',start:1250,end:1350}]});
 expect(f).toHaveBeenCalledTimes(2);
});
