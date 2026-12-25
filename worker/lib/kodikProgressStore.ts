import type {Env} from '../env';
import type {AnimeFull} from '../../shared/types';
import type {KodikCreditRow,KodikLoggedKind} from './kodikProgressPlan';
import {now} from './http';
import {logEntryChange,type EntryRow} from './entries';
import {writeEpisodeMark} from './kodikEpisodeMarks';

export async function readKodikHistory(env:Env,userId:number,animeId:number){
 const entry=await env.DB.prepare('SELECT episode FROM entries WHERE user_id=? AND anime_id=?').bind(userId,animeId).first<{episode:number}>();
 const rows=(await env.DB.prepare(`SELECT episode, CASE
 WHEN MIN(CASE WHEN kodik_kind='filler' THEN 1 ELSE 0 END)=1 THEN 'filler'
 WHEN MIN(CASE WHEN kodik_kind='recap' THEN 1 ELSE 0 END)=1 THEN 'recap'
 WHEN MIN(CASE WHEN kodik_kind='mark' THEN 1 ELSE 0 END)=1 THEN 'mark'
 ELSE 'played' END AS kind FROM watch_log WHERE user_id=? AND anime_id=? GROUP BY episode`).bind(userId,animeId).all<{episode:number;kind:KodikLoggedKind}>()).results;
 return {contiguous:entry?.episode??0,existing:new Map(rows.map(r=>[r.episode,r.kind]))};
}

/** Statements shared by playback credits and manual marks. */
function trackerWrites(env:Env,userId:number,a:AnimeFull,aired:number,t:number){
 const db=env.DB,total=a.episodes?.count||(a.kindAlias==='movie'?1:null);
 const snapshot=()=>db.prepare('SELECT * FROM entries WHERE user_id=? AND anime_id=?').bind(userId,a.id);
 const ensure=db.prepare(`INSERT INTO entries (user_id,anime_id,status,episode,title,url,poster,episodes_total,episodes_aired,duration_min,genres,kind,year,started_at,updated_at,mal_id)
 VALUES (?1,?2,'watching',0,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?12,?13)
 ON CONFLICT(user_id,anime_id) DO UPDATE SET mal_id=excluded.mal_id WHERE entries.mal_id IS NULL AND excluded.mal_id IS NOT NULL`).bind(userId,a.id,a.title,a.url,a.poster,total,aired,a.durationMin??null,JSON.stringify(a.genres||[]),a.kind,a.year,t,a.malId??null);
 // Отметки глазом ведут список тайтла так же, как просмотр: без них на месте отмеченной серии оставалась дыра и список не двигался дальше.
 const marked=db.prepare(`INSERT INTO watch_log (user_id,anime_id,episode,minutes,at,filler_skipped,kodik_kind)
 SELECT ?1,?2,m.episode,?3,?4,0,'mark' FROM kodik_episode_marks m JOIN entries e ON e.user_id=m.user_id AND e.anime_id=m.anime_id
 WHERE m.user_id=?1 AND m.anime_id=?2 AND m.watched=1 AND m.episode>e.episode AND m.episode<=?5
 AND NOT EXISTS(SELECT 1 FROM watch_log w WHERE w.user_id=?1 AND w.anime_id=?2 AND w.episode=m.episode)`).bind(userId,a.id,a.durationMin||24,t,aired);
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
 return {snapshot,ensure,marked,advance,finish};
}
async function journal(env:Env,userId:number,a:AnimeFull,before:EntryRow|null,after:EntryRow|undefined,t:number){
 if(!after||before&&before.episode===after.episode&&before.status===after.status)return;
 // The tracker journal is secondary, like the normal V5 entry path.
 // A journal outage must not reject an already committed playback credit.
 try{await logEntryChange(env,userId,a,before,{status:after.status,episode:after.episode,score:after.score,favorite:!!after.favorite_at},t);}
 catch{console.warn('Playback credit saved; entry journal write failed');}
}
/** Отметка глазом: меняет список у плеера и сам трекер. Снятие убирает только то, что добавила сама отметка. */
export async function writeManualMark(env:Env,userId:number,a:AnimeFull,aired:number,episode:number,watched:boolean){
 await writeEpisodeMark(env,userId,a.id,episode,watched);
 const t=now(),w=trackerWrites(env,userId,a,aired,t),db=env.DB;
 const undo=[
  db.prepare(`UPDATE entries SET episode=episode-1,updated_at=?4,completed_at=NULL,status=CASE WHEN status='completed' THEN 'watching' ELSE status END
 WHERE user_id=?1 AND anime_id=?2 AND episode=?3 AND EXISTS(SELECT 1 FROM watch_log WHERE user_id=?1 AND anime_id=?2 AND episode=?3 AND kodik_kind='mark')`).bind(userId,a.id,episode,t),
  db.prepare("DELETE FROM watch_log WHERE user_id=? AND anime_id=? AND episode=? AND kodik_kind='mark'").bind(userId,a.id,episode)
 ];
 const result=await db.batch<EntryRow>([w.snapshot(),...(watched?[w.ensure,w.marked,w.advance,w.finish]:undo),w.snapshot()]);
 const after=result[result.length-1].results[0];
 await journal(env,userId,a,result[0].results[0]??null,after,t);
 return {contiguous:after?.episode??0};
}

/** One validated claim per atomic batch. Never call the cumulative upsertEntry:
 * it would synthesize unwatched history. SQL rechecks duplicates and current
 * tracker position inside the transaction, including concurrent submissions. */
export async function writeKodikCredit(env:Env,userId:number,a:AnimeFull,aired:number,row:KodikCreditRow){
 const t=now(),minutes=row.seconds===null?0:Math.round(row.seconds/60);
 const db=env.DB,{snapshot,ensure,marked,advance,finish}=trackerWrites(env,userId,a,aired,t);
 const insert=db.prepare(`INSERT INTO watch_log (user_id,anime_id,episode,minutes,at,filler_skipped,kodik_kind,kodik_seconds)
 SELECT ?1,?2,?3,?4,?5,?6,?7,?8 WHERE
 NOT EXISTS(SELECT 1 FROM watch_log WHERE user_id=?1 AND anime_id=?2 AND episode=?3)
 AND EXISTS(SELECT 1 FROM entries WHERE user_id=?1 AND anime_id=?2 AND episode<?3)`).bind(userId,a.id,row.episode,minutes,t,row.kind==='filler'?1:0,row.kind,row.seconds);
 const replace=db.prepare(`UPDATE watch_log SET minutes=?4,filler_skipped=0,kodik_kind='played',kodik_seconds=?5
 WHERE user_id=?1 AND anime_id=?2 AND episode=?3 AND kodik_kind IN ('filler','recap','mark')
 AND (SELECT COUNT(*) FROM watch_log WHERE user_id=?1 AND anime_id=?2 AND episode=?3)=1`).bind(userId,a.id,row.episode,minutes,row.seconds);
 // Snapshot both sides in the same transaction. The V5 journal helper uses
 // the actual transition, not the submitted episode (which may leave gaps).
 const result=await db.batch<EntryRow>([snapshot(),ensure,insert,...(row.kind==='played'?[replace]:[]),marked,advance,finish,snapshot()]);
 const before=result[0].results[0]??null,after=result[result.length-1].results[0];
 await journal(env,userId,a,before,after,t);
 return {changed:(result[2].meta.changes??0)>0||(row.kind==='played'&&(result[3].meta.changes??0)>0)};
}
