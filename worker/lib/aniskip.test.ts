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
    expect(fetcher).toHaveBeenCalledTimes(1);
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
   {skipType:'ed',episodeLength:1420,interval:{startTime:1300,endTime:1420}}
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
