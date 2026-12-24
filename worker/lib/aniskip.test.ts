import {describe,it,expect,vi} from 'vitest';
import {lookupAniSkip} from './aniskip';
describe('AniSkip metadata adapter',()=>{
  it('uses exact MAL ID, episode, duration and only OP/ED query types',async()=>{
    const fetcher=vi.fn(async()=>new Response(JSON.stringify({found:true,results:[{skipType:'op',episodeLength:1440,interval:{startTime:30,endTime:120}}]}))) as unknown as typeof fetch;
    expect(await lookupAniSkip(55501,7,1440,fetcher)).toEqual({state:'available',duration:1440,segments:[{kind:'op',start:30,end:120}]});
    const url=new URL(String(vi.mocked(fetcher).mock.calls[0][0]));
    expect(url.origin+url.pathname).toBe('https://api.aniskip.com/v2/skip-times/55501/7');
    expect(url.searchParams.getAll('types')).toEqual(['op','ed']);
    expect(url.searchParams.get('episodeLength')).toBe('1440');
    await lookupAniSkip(55501,7,1440,fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('returns unavailable for rate limit without retries',async()=>{
    const fetcher=vi.fn(async()=>new Response('',{status:429})) as unknown as typeof fetch;
    expect((await lookupAniSkip(55502,1,1440,fetcher)).state).toBe('unavailable');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('does not query without a valid duration and ID',async()=>{
    const fetcher=vi.fn() as unknown as typeof fetch;
    expect((await lookupAniSkip(0,1,0,fetcher)).state).toBe('unavailable');
    expect(fetcher).not.toHaveBeenCalled();
  });
});

it('uses the documented all-length lookup only as fallback and rejects mismatched cuts',async()=>{
 const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
  const url=new URL(String(input));
  return Response.json(url.searchParams.get('episodeLength')==='0'?{found:true,results:[
   {skipType:'op',episodeLength:1440,interval:{startTime:30,endTime:120}},
   {skipType:'ed',episodeLength:1420,interval:{startTime:1290,endTime:1410}}
  ]}:{found:false});
 }) as unknown as typeof fetch;
 expect(await lookupAniSkip(55503,1,1440,fetcher)).toEqual({state:'available',duration:1440,segments:[{kind:'op',start:30,end:120}]});
 expect(fetcher).toHaveBeenCalledTimes(2);
});

it('cancels oversized chunked upstream responses without buffering the entire body',async()=>{
 let canceled=false,reads=0;
 const body=new ReadableStream<Uint8Array>({pull(c){reads++;c.enqueue(new Uint8Array(32768));},cancel(){canceled=true;}});
 const f=vi.fn(async()=>new Response(body)) as unknown as typeof fetch;
 expect((await lookupAniSkip(55509,1,1440,f)).state).toBe('unavailable');
 expect(canceled).toBe(true);expect(reads).toBeLessThan(10);
});

it('finds a terminal ED in a shorter cut while preserving post-credit footage',async()=>{
 const op={skipType:'op',episodeLength:1468.7084,interval:{startTime:30.685,endTime:120.685}};
 const ed={skipType:'ed',episodeLength:1434.64,interval:{startTime:1344.5,endTime:1434.5}};
 const f=vi.fn(async(input:RequestInfo|URL)=>Response.json({found:true,results:new URL(String(input)).searchParams.get('episodeLength')==='0'?[op,ed]:[op]})) as unknown as typeof fetch;
 expect(await lookupAniSkip(55510,2,1468.7084,f)).toEqual({state:'available',duration:1468.7084,segments:[{kind:'op',start:30.685,end:120.685},{kind:'ed',start:1344.5,end:1434.5}]});
 expect(f).toHaveBeenCalledTimes(2);
});
it('rejects unrelated or conflicting shorter ED versions',async()=>{
 const op={skipType:'op',episodeLength:1469,interval:{startTime:30,endTime:120}};
 for(const [n,ed] of [
  [55511,[{skipType:'ed',episodeLength:1400,interval:{startTime:1310,endTime:1400}}]],
  [55512,[{skipType:'ed',episodeLength:1435,interval:{startTime:1300,endTime:1390}}]],
  [55513,[{skipType:'ed',episodeLength:1435,interval:{startTime:1345,endTime:1435}},{skipType:'ed',episodeLength:1440,interval:{startTime:1350,endTime:1440}}]]
 ] as const){
  const f=vi.fn(async(input:RequestInfo|URL)=>Response.json({found:true,results:new URL(String(input)).searchParams.get('episodeLength')==='0'?[op,...ed]:[op]})) as unknown as typeof fetch;
  expect((await lookupAniSkip(n,2,1469,f)).segments).toEqual([{kind:'op',start:30,end:120}]);
 }
});
