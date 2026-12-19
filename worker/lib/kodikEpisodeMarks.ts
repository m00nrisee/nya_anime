import type {Env} from '../env';
export async function readEpisodeMarks(env:Env,user:number,anime:number,aired:number):Promise<[number,boolean][]>{
 const rows=await env.DB.prepare('SELECT episode,watched FROM kodik_episode_marks WHERE user_id=? AND anime_id=? AND episode<=? ORDER BY episode').bind(user,anime,aired).all<{episode:number;watched:number}>();
 return rows.results.map(r=>[r.episode,r.watched===1]);
}
export async function writeEpisodeMark(env:Env,user:number,anime:number,ep:number,watched:boolean){
 await env.DB.prepare('INSERT INTO kodik_episode_marks(user_id,anime_id,episode,watched) VALUES(?,?,?,?) ON CONFLICT(user_id,anime_id,episode) DO UPDATE SET watched=excluded.watched').bind(user,anime,ep,watched?1:0).run();
}
export async function clearEpisodeMark(env:Env,user:number,anime:number,ep:number){
 await env.DB.prepare('DELETE FROM kodik_episode_marks WHERE user_id=? AND anime_id=? AND episode=?').bind(user,anime,ep).run();
}
