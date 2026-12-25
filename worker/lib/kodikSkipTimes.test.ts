import {describe,it,expect,vi} from 'vitest';
import {parseKodikSkipMetadata,lookupPlaybackSkipTimes} from './kodikSkipTimes';
const html=(s:string)=>'<script>playerSettings.skipButton = parseSkipButton("'+s+'", "anime");</script>';
const source={state:'available' as const,animeId:111,episode:220,trackId:'735',season:1,url:'https://kodikplayer.com/seria/123/abc/720p',origin:'https://kodikplayer.com'};
describe('source-specific metadata',()=>{
 it('uses the opening and ending for the actual hosted version',()=>expect(parseKodikSkipMetadata(html('0:30-1:50,20:50-22:30'),1359)).toEqual([{kind:'op',start:30,end:110},{kind:'ed',start:1250,end:1350}]));
 it('rejects ambiguous, conflicting or out-of-range metadata',()=>{
  for(const input of ['0:30-1:50,22:55-24:05','0:30-1:50,2:00-3:20','0:30-1:50,1:4x-2:00','9:00-10:30'])expect(parseKodikSkipMetadata(html(input),1359)).toEqual([]);
  expect(parseKodikSkipMetadata(html('0:30-1:50,20:50-22:30')+html('0:30-1:50,20:50-22:30'),1359)).toEqual([]);
 });
 it('keeps the opening when the ending is padded past the end of the video',()=>
  expect(parseKodikSkipMetadata(html('0:00-1:30,21:20-24:00'),1415.061)).toEqual([{kind:'op',start:0,end:90},{kind:'ed',start:1280,end:1415.061}]));
 it('uses a single interval and ignores short previews',()=>{
  expect(parseKodikSkipMetadata(html('0:30-1:50'),1359)).toEqual([{kind:'op',start:30,end:110}]);
  expect(parseKodikSkipMetadata(html('20:50-22:30'),1359)).toEqual([{kind:'ed',start:1250,end:1350}]);
  expect(parseKodikSkipMetadata(html('0:30-1:50,20:50-22:30,22:35-22:39'),1361)).toHaveLength(2);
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

it('retries a failed provider page once, then asks the client to try again',async()=>{
 const good=vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(new Response(html('0:30-1:50,20:50-22:30'),{headers:{'content-type':'text/html'}})) as unknown as typeof fetch;
 const one=await lookupPlaybackSkipTimes({...source,url:'https://kodikplayer.com/seria/126/abc/720p'},null,1359,'https://nyani.uk',good);
 expect(one.segments).toHaveLength(2);expect(one.retry).toBeUndefined();expect(good).toHaveBeenCalledTimes(2);
 const bad=vi.fn(async()=>new Response('',{status:503})) as unknown as typeof fetch;
 expect(await lookupPlaybackSkipTimes({...source,url:'https://kodikplayer.com/seria/127/abc/720p'},null,1359,'https://nyani.uk',bad)).toEqual({state:'unavailable',duration:1359,segments:[],retry:true});
});
it('narrows timings from a slightly different cut so the skip stays inside the segment',async()=>{
 const f=vi.fn(async(input:RequestInfo|URL)=>new URL(String(input)).hostname==='api.aniskip.com'
  ?Response.json({found:true,results:[{skipType:'op',episodeLength:1376.98,interval:{startTime:5,endTime:95}},{skipType:'ed',episodeLength:1400,interval:{startTime:1290,endTime:1380}}]})
  :new Response('<html></html>',{headers:{'content-type':'text/html'}})) as unknown as typeof fetch;
 expect((await lookupPlaybackSkipTimes({...source,url:'https://kodikplayer.com/seria/128/abc/720p'},55520,1366.059,'https://nyani.uk',f)).segments).toEqual([{kind:'op',start:5,end:84.079}].map(s=>({...s,end:expect.closeTo(s.end,3)})));
 const longer=await lookupPlaybackSkipTimes({...source,url:'https://kodikplayer.com/seria/129/abc/720p'},55520,1386.98,'https://nyani.uk',f);
 expect(longer.segments[0]).toEqual({kind:'op',start:expect.closeTo(15,3),end:95});
});
