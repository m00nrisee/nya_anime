import type {Env} from '../env';
import type {AnimeFull} from '../../shared/types';
import type {KodikCreditRow} from './kodikProgressPlan';
import {now} from './http';
import {logEntryChange,type EntryRow} from './entries';

export async function readKodikHistory(env:Env,userId:number,animeId:number){
 const entry=await env.DB.prepare('SELECT episode FROM entries WHERE user_id=? AND anime_id=?').bind(userId,animeId).first<{episode:number}>();
 const rows=(await env.DB.prepare(`SELECT episode, CASE
 WHEN MIN(CASE WHEN kodik_kind='filler' THEN 1 ELSE 0 END)=1 THEN 'filler'
 WHEN MIN(CASE WHEN kodik_kind='recap' THEN 1 ELSE 0 END)=1 THEN 'recap'
 ELSE 'played' END AS kind FROM watch_log WHERE user_id=? AND anime_id=? GROUP BY episode`).bind(userId,animeId).all<{episode:number;kind:KodikCreditRow['kind']}>()).results;
 return {contiguous:entry?.episode??0,existing:new Map(rows.map(r=>[r.episode,r.kind]))};
}

/** One validated claim per atomic batch. Never call the cumulative upsertEntry:
 * it would synthesize unwatched history. SQL rechecks duplicates and current
 * tracker position inside the transaction, including concurrent submissions. */
export async function writeKodikCredit(env:Env,userId:number,a:AnimeFull,aired:number,row:KodikCreditRow){
 const t=now(),total=a.episodes?.count||(a.kindAlias==='movie'?1:null),minutes=row.seconds===null?0:Math.round(row.seconds/60);
 const db=env.DB;
 const snapshot=()=>db.prepare('SELECT * FROM entries WHERE user_id=? AND anime_id=?').bind(userId,a.id);
 const ensure=db.prepare(`INSERT INTO entries (user_id,anime_id,status,episode,title,url,poster,episodes_total,episodes_aired,duration_min,genres,kind,year,started_at,updated_at,mal_id)
 VALUES (?1,?2,'watching',0,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?12,?13)
 ON CONFLICT(user_id,anime_id) DO UPDATE SET mal_id=excluded.mal_id WHERE entries.mal_id IS NULL AND excluded.mal_id IS NOT NULL`).bind(userId,a.id,a.title,a.url,a.poster,total,aired,a.durationMin??null,JSON.stringify(a.genres||[]),a.kind,a.year,t,a.malId??null);
 const insert=db.prepare(`INSERT INTO watch_log (user_id,anime_id,episode,minutes,at,filler_skipped,kodik_kind,kodik_seconds)
 SELECT ?1,?2,?3,?4,?5,?6,?7,?8 WHERE
 NOT EXISTS(SELECT 1 FROM watch_log WHERE user_id=?1 AND anime_id=?2 AND episode=?3)
 AND EXISTS(SELECT 1 FROM entries WHERE user_id=?1 AND anime_id=?2 AND episode<?3)`).bind(userId,a.id,row.episode,minutes,t,row.kind==='filler'?1:0,row.kind,row.seconds);
 const replace=db.prepare(`UPDATE watch_log SET minutes=?4,filler_skipped=0,kodik_kind='played',kodik_seconds=?5
 WHERE user_id=?1 AND anime_id=?2 AND episode=?3 AND kodik_kind IN ('filler','recap')
 AND (SELECT COUNT(*) FROM watch_log WHERE user_id=?1 AND anime_id=?2 AND episode=?3)=1`).bind(userId,a.id,row.episode,minutes,row.seconds);
 // The first end of a consecutive run is the new tracker position. Starting
 // only when the immediate next episode exists prevents jumping over holes.
 const advance=db.prepare(`UPDATE entries SET episode=COALESCE((
 SELECT MIN(w.episode) FROM watch_log w WHERE w.user_id=?1 AND w.anime_id=?2
 AND w.episode>entries.episode AND w.episode<=?3 AND
 (w.episode=?3 OR NOT EXISTS(SELECT 1 FROM watch_log z WHERE z.user_id=?1 AND z.anime_id=?2 AND z.episode=w.episode+1))
 ),episode), updated_at=?4, started_at=COALESCE(started_at,?4),
 status=CASE WHEN status IN ('planned','paused') THEN 'watching' ELSE status END
 WHERE user_id=?1 AND anime_id=?2 AND episode<?3
 AND EXISTS(SELECT 1 FROM watch_log WHERE user_id=?1 AND anime_id=?2 AND episode=entries.episode+1)`).bind(userId,a.id,aired,t);
 const finish=db.prepare(`UPDATE entries SET status='completed',completed_at=COALESCE(completed_at,?4),updated_at=?4
 WHERE user_id=?1 AND anime_id=?2 AND episode>=?3 AND status NOT IN ('completed','dropped') AND ?5=1`).bind(userId,a.id,total??aired,t,total!==null&&aired>=total&&a.statusAlias==='released'?1:0);
 // Snapshot both sides in the same transaction. The V5 journal helper uses
 // the actual transition, not the submitted episode (which may leave gaps).
 const result=await db.batch<EntryRow>([snapshot(),ensure,insert,...(row.kind==='played'?[replace]:[]),advance,finish,snapshot()]);
 const before=result[0].results[0]??null,after=result[result.length-1].results[0];
 if(after&&(!before||before.episode!==after.episode||before.status!==after.status)){
  // The tracker journal is secondary, like the normal V5 entry path.
  // A journal outage must not reject an already committed playback credit.
  try{await logEntryChange(env,userId,a,before,{status:after.status,episode:after.episode,score:after.score,favorite:!!after.favorite_at},t);}
  catch{console.warn('Playback credit saved; entry journal write failed');}
 }
 return {changed:(result[2].meta.changes??0)>0||(row.kind==='played'&&(result[3].meta.changes??0)>0)};
}
