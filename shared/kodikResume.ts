import {parseTerminalRange,normalizePlayed, type PlaybackCheckpoint,type PlayedRange} from './playbackProgress';
import {validVideoDuration} from './skipTimes';
/** A saved checkpoint is self-reported resume data, never proof of completion.
 * Reject malformed values; preserve disjoint played ranges and independently
 * revalidate claimed OP/ED on the completion route. */
export function parseKodikResume(value:unknown):PlaybackCheckpoint|null{
 if(!value||typeof value!=='object')return null;
 const v=value as Record<string,unknown>;
 if(!validVideoDuration(v.duration)||typeof v.position!=='number'||!Number.isFinite(v.position)||v.position<0||v.position>v.duration||typeof v.complete!=='boolean')return null;
 const duration=v.duration;
 function ranges(raw:unknown):PlayedRange[]|null{
  if(!Array.isArray(raw)||raw.length>256)return null;
  const result:PlayedRange[]=[];
  for(const r of raw){
   if(!Array.isArray(r)||r.length!==2||typeof r[0]!=='number'||typeof r[1]!=='number'||!Number.isFinite(r[0])||!Number.isFinite(r[1])||r[0]<0||r[0]>=r[1]||r[1]>duration)return null;
   result.push([r[0],r[1]]);
  }
  return normalizePlayed(result,duration);
 }
 const played=ranges(v.played),approvedSkips=ranges(v.approvedSkips??[]);
 if(!played||!approvedSkips)return null;
 const covered=played.reduce((n,[a,b])=>n+b-a,0);
 const tailSkipped=parseTerminalRange(v.tailSkipped,duration,v.position);
 if(v.tailSkipped!==undefined&&!tailSkipped)return null;
 const credited=normalizePlayed([...played,...approvedSkips,...(tailSkipped?[tailSkipped]:[])],duration).reduce((n,[a,b])=>n+b-a,0);
 return {position:v.position,duration,played,covered,approvedSkips,...(tailSkipped?{tailSkipped}:{}),complete:v.complete&&credited/duration>=.9&&v.position/duration>=.9};
}
