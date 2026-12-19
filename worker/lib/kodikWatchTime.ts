import type {Env} from '../env';
import {validatedTail,normalizePlayed,type PlaybackCheckpoint} from '../../shared/playbackProgress';
import type {SkipSegment} from '../../shared/skipTimes';
export function measuredTime(cp:PlaybackCheckpoint,segments:readonly SkipSegment[]){
 const played=normalizePlayed(cp.played,cp.duration);
 const skip=(cp.approvedSkips??[]).filter(([from,to])=>segments.some(s=>(s.kind==='op'||s.kind==='ed')&&from>=s.start&&to<=s.end));
 const tail=validatedTail(cp.tailSkipped,cp.duration,cp.position,segments);
 const length=(ranges:readonly (readonly [number,number])[])=>Math.floor(ranges.reduce((sum,[from,to])=>sum+to-from,0));
 return {playedSeconds:length(played),creditedSeconds:length(normalizePlayed([...played,...skip,...(tail?[tail]:[])],cp.duration))};
}
export function watchTimeStatement(env:Env,userId:number,sessionId:string,animeId:number,source:{ep:number;track:string;season:number;hash:string},time:ReturnType<typeof measuredTime>){
 return env.DB.prepare(`INSERT INTO kodik_watch_time(user_id,session_id,anime_id,episode,track_id,season,source_hash,played_seconds,credited_seconds,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,session_id) DO UPDATE SET
 played_seconds=MAX(kodik_watch_time.played_seconds,excluded.played_seconds),
 credited_seconds=MAX(kodik_watch_time.credited_seconds,excluded.credited_seconds),updated_at=excluded.updated_at
 WHERE kodik_watch_time.anime_id=excluded.anime_id AND kodik_watch_time.episode=excluded.episode AND kodik_watch_time.track_id=excluded.track_id AND kodik_watch_time.season=excluded.season AND kodik_watch_time.source_hash=excluded.source_hash`).bind(userId,sessionId,animeId,source.ep,source.track,source.season,source.hash,time.playedSeconds,time.creditedSeconds,Date.now());
}
export async function readWatchTime(env:Env,userId:number){
 return await env.DB.prepare('SELECT COALESCE(SUM(played_seconds),0) AS playedSeconds,COALESCE(SUM(credited_seconds),0) AS creditedSeconds FROM kodik_watch_time WHERE user_id=?').bind(userId).first<{playedSeconds:number;creditedSeconds:number}>()??{playedSeconds:0,creditedSeconds:0};
}
