import {describe,it,expect} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

describe('Kodik progress in local D1',()=>{
 it('keeps gaps, deduplicates concurrent claims, replaces only player skips and isolates accounts',async()=>{
  const bundle=await build({stdin:{contents:`
   import {writeKodikCredit,readKodikHistory} from './worker/lib/kodikProgressStore.ts';
   import {readEpisodeMarks,writeEpisodeMark,clearEpisodeMark} from './worker/lib/kodikEpisodeMarks.ts';
   import {watchTimeStatement,readWatchTime} from './worker/lib/kodikWatchTime.ts';
   const anime={id:111,title:'Test',url:'test',poster:null,episodes:{count:4,aired:4},kind:'TV',kindAlias:'tv',statusAlias:'released',durationMin:24,malId:20,genres:[],year:2002};
   export default {async fetch(req,env){
    const {user=1,row,watch,mark}=await req.json();
    if(mark){if(mark.clear)await clearEpisodeMark(env,user,111,mark.ep);else await writeEpisodeMark(env,user,111,mark.ep,mark.watched);return Response.json(await readEpisodeMarks(env,user,111,4));}
    if(watch)await watchTimeStatement(env,user,watch.id,111,{ep:1,track:'735',season:1,hash:'source'},{playedSeconds:watch.seconds,creditedSeconds:watch.seconds+5}).run();
    if(watch)return Response.json(await readWatchTime(env,user));
    if(row)await writeKodikCredit(env,user,anime,4,row);
    const h=await readKodikHistory(env,user,anime.id);
    return Response.json({contiguous:h.contiguous,history:[...h.existing]});
   }};
  `,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
  const mf=new Miniflare(convertV4MiniflareOptions({modules:true,compatibilityDate:'2025-09-01',cf:false,script:bundle.outputFiles[0].text,d1Databases:{DB:'kodik-test'}}));
  try{
   const db=await mf.getD1Database('DB');
   for(const file of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort()){
    const sql=readFileSync('migrations/'+file,'utf8').replace(/--[^\n]*/g,'');
    await db.batch(sql.split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
   }
   for(const user of [1,2])await db.prepare("INSERT INTO users(id,login,name,pass_hash,pass_salt,created_at) VALUES(?,?,?,?,?,0)").bind(user,'u'+user,'test','unused','unused').run();
   const send=async(episode:number,kind='played',action='insert',user=1)=>await(await mf.dispatchFetch('http://localhost/',{method:'POST',body:JSON.stringify({user,row:{episode,kind,action,seconds:1200}})})).json();
   expect(await send(3)).toMatchObject({contiguous:0,history:[[3,'played']]});
   expect(await db.prepare('SELECT mal_id FROM entries WHERE user_id=1').first()).toMatchObject({mal_id:20});
   expect(await db.prepare('SELECT action,after FROM entry_log WHERE user_id=1').first()).toMatchObject({action:'add',after:'{"status":"watching","episode":0,"score":null,"favorite":false}'});
   await db.prepare('UPDATE entries SET favorite_at=123,score=9 WHERE user_id=1').run();
   expect(await send(1)).toMatchObject({contiguous:1});
   await Promise.all([send(2,'filler'),send(2,'filler')]);
   expect((await db.prepare('SELECT episode FROM entries WHERE user_id=1').first()).episode).toBe(3);
   expect((await db.prepare('SELECT COUNT(*) AS n FROM watch_log WHERE user_id=1 AND episode=2').first()).n).toBe(1);
   expect((await db.prepare('SELECT filler_skipped FROM watch_log WHERE user_id=1 AND episode=2').first()).filler_skipped).toBe(1);
   expect(await db.prepare("SELECT COUNT(*) n FROM entry_log WHERE user_id=1 AND action='episode'").first()).toMatchObject({n:1});
   expect(await db.prepare("SELECT after FROM entry_log WHERE user_id=1 AND action='episode'").first()).toMatchObject({after:'3'});
   expect(await send(2,'played','replace_skip')).toMatchObject({contiguous:3,history:[[1,'played'],[2,'played'],[3,'played']]});
   expect((await db.prepare('SELECT filler_skipped,kodik_seconds FROM watch_log WHERE user_id=1 AND episode=2').first())).toMatchObject({filler_skipped:0,kodik_seconds:1200});
   await db.prepare('INSERT INTO watch_log(user_id,anime_id,episode,minutes,at) VALUES(1,111,4,24,1)').run();
   expect(await send(4)).toMatchObject({contiguous:4});
   expect(await db.prepare('SELECT status,score,favorite_at FROM entries WHERE user_id=1').first()).toMatchObject({status:'completed',score:9,favorite_at:123});
   expect(await db.prepare("SELECT before,after FROM entry_log WHERE user_id=1 AND action='status'").first()).toMatchObject({before:'"watching"',after:'"completed"'});
   expect(await db.prepare('SELECT minutes,kodik_kind FROM watch_log WHERE user_id=1 AND episode=4').first()).toMatchObject({minutes:24,kodik_kind:null});
   expect(await send(4,'played','insert',2)).toMatchObject({contiguous:0,history:[[4,'played']]});
   const watch=async(id:string,seconds:number,user=1)=>await(await mf.dispatchFetch('http://localhost/',{method:'POST',body:JSON.stringify({user,watch:{id,seconds}})})).json();
   expect(await watch('a',30)).toEqual({playedSeconds:30,creditedSeconds:35});
   expect(await watch('a',15)).toEqual({playedSeconds:30,creditedSeconds:35});
   expect(await watch('a',50)).toEqual({playedSeconds:50,creditedSeconds:55});
   expect(await watch('b',20)).toEqual({playedSeconds:70,creditedSeconds:80});
   expect(await watch('a',10,2)).toEqual({playedSeconds:10,creditedSeconds:15});
   const mark=async(ep:number,watched:boolean,user=1,clear=false)=>await(await mf.dispatchFetch('http://localhost/',{method:'POST',body:JSON.stringify({user,mark:{ep,watched,clear}})})).json();
   expect(await mark(3,false)).toEqual([[3,false]]);
   expect(await mark(2,true)).toEqual([[2,true],[3,false]]);
   expect(await mark(3,true,2)).toEqual([[3,true]]);
   expect(await mark(3,true,1,true)).toEqual([[2,true]]);
   expect((await db.prepare('SELECT COUNT(*) n FROM watch_log WHERE user_id=1').first()).n).toBe(4);
   // Resume is keyed by account, title, episode, translation and season, not extension history.
   for(const user of [1,2])await db.prepare('INSERT INTO kodik_resume VALUES (?,?,?,?,?,?,?,?)').bind(user,111,1,'735',1,'hash-'+user,JSON.stringify({position:user*10}),user).run();
   expect(await db.prepare('SELECT checkpoint FROM kodik_resume WHERE user_id=? AND anime_id=? AND episode=? AND track_id=? AND season=? AND source_hash=?').bind(1,111,1,'735',1,'hash-2').first()).toBeNull();
   expect(await db.prepare('SELECT checkpoint FROM kodik_resume WHERE user_id=? AND anime_id=? AND episode=? AND track_id=? AND season=? AND source_hash=?').bind(2,111,1,'735',1,'hash-2').first()).toMatchObject({checkpoint:'{"position":20}'});

  }finally{await mf.dispose();}
 },20000);
});
