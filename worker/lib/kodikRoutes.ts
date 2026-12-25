import type {Ctx} from '../routes';
import type {Env} from '../env';
import {Router,json,bad,notFound,HttpError} from './http';
import {requireUser,sha256} from './auth';
import {getAnime} from './yani';
import { lookupAniSkip } from './aniskip';
import { lookupPlaybackSkipTimes } from './kodikSkipTimes';
import {validatedTail,parseTerminalRange} from '../../shared/playbackProgress';
import { validVideoDuration } from '../../shared/skipTimes';
import { readWatchMarkers } from '../../shared/watchNavigation';
import { parseKodikResume } from '../../shared/kodikResume';
import {measuredTime,watchTimeStatement,readWatchTime} from './kodikWatchTime';
import { planKodikProgress } from './kodikProgressPlan';
import { readKodikHistory,writeKodikCredit,writeManualMark } from './kodikProgressStore';
import {lookupEpisodeDetails,validMalId} from './episodeDetails';
import {localizeEpisodeTitles,isRussianEpisodeTitle} from './episodeRussian';
import {EPISODE_DETAILS_PAGE_SIZE} from '../../shared/playback';
import {readEpisodeMarks,clearEpisodeMark} from './kodikEpisodeMarks';
import { playbackStatus } from './playback';
import {publicPlaybackConfig,publicTitleAllowed,limitPublicPlayback,requirePublicPlaybackWrite,limitPublicAccountWrite,readPlaybackBody} from './kodikPublic';
import { lookupKodikCatalog,lookupKodikSource,kodikPreviewFetcher } from './kodikLookup';
import { authorizedTitle,parsePreviewOrigins } from './kodikSource';
import guidesArchive from '../data/guides.json';
const posInt=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;

const loopback=(url:URL)=>['localhost','127.0.0.1','[::1]'].includes(url.hostname);
const localAccountEnabled=(env:Env,url:URL)=>env.KODIK_PROGRESS_PREVIEW==='1'&&env.LOCAL_BOOTSTRAP==='1'&&env.KODIK_EMBED_PREVIEW==='1'&&env.KODIK_CATALOG_PREVIEW==='1'&&loopback(url);
function configuredMode(req:Request,env:Env,url:URL,publicMode:boolean){
 if(publicMode)return publicPlaybackConfig(req,env,url);
 if(!env.KODIK_API_TOKEN||!env.KODIK_PREVIEW_COUNTRY)return null;
 return {token:env.KODIK_API_TOKEN,country:env.KODIK_PREVIEW_COUNTRY,ids:env.KODIK_AUTHORIZED_SHIKIMORI_IDS,origins:parsePreviewOrigins(env.KODIK_PREVIEW_ORIGINS)};
}
function sanitizePublic<T extends {state:string;reason?:string}>(value:T,publicMode:boolean){
 return publicMode&&value.state!=='available'?{state:value.state,reason:value.reason}:value;
}
async function publicAnime(req:Request,env:Env,url:URL,id:string){
 const config=publicPlaybackConfig(req,env,url);
 if(!config||!/^\d{1,10}$/.test(id)||Number(id)<1)return null;
 await limitPublicPlayback(req,env);
 const a=await getAnime(id).catch(()=>null);
 if(!a||a.id!==Number(id)||!a.shikimoriId||!publicTitleAllowed(config,a.shikimoriId)||a.statusAlias==='announcement')return null;
 const total=a.episodes?.count??0,rawAired=a.episodes?.aired||(a.statusAlias==='released'?(total||(a.kindAlias==='movie'?1:0)):0);
 const aired=Math.min(rawAired,total||rawAired),kind=a.kindAlias==='movie'?'movie' as const:['tv','ona','ova'].includes(a.kindAlias??'')?'serial' as const:null;
 if(!kind||!posInt(aired)||aired>100000)return null;
 return {a,config,aired,kind};
}
export function registerKodikRoutes(router:Router<Ctx>){
 router.get('/api/playback/status',(req,{env,url})=>json(publicPlaybackConfig(req,env,url)?{state:'available'}:playbackStatus()));
 router.get('/api/playback/public-availability/:id',async(req,{env,url},{id})=>json({animeId:Number(id),available:!!await publicAnime(req,env,url,id)}));
 registerMode(router,false);registerMode(router,true);registerCommonRoutes(router);
}
function registerMode(router:Router<Ctx>,publicMode:boolean){
 const path=(name:string)=>'/api/playback/'+(publicMode?'public-':'preview-')+name;
 const fetcher=(env:Env)=>kodikPreviewFetcher(!publicMode&&env.KODIK_LOCAL_BRIDGE==='1');
 const skipEnabled=(env:Env)=>publicMode?env.ANISKIP_PUBLIC==='1':env.ANISKIP_PREVIEW==='1';
 async function account(req:Request,env:Env,url:URL){
  if(publicMode?!publicPlaybackConfig(req,env,url):!localAccountEnabled(env,url))throw new HttpError(403,'Сохранение просмотра отключено');
  const u=await requireUser(req,env);if(!publicMode&&u.role!=='admin')throw new HttpError(403,'Только для админа');
  if(publicMode){
   requirePublicPlaybackWrite(req,url);
   await limitPublicPlayback(req,env,req.method==='GET'?'read':'write');
   if(req.method!=='GET')await limitPublicAccountWrite(env,u.id);
  }
  return u;
 }
router.get(path('time'),async(req,{env,url})=>{
 const u=await account(req,env,url);
 return json(await readWatchTime(env,u.id));
});
// Metadata only; public access requires title and territory authorization.
router.get(path('catalog/:id'), async (req,{env,url},{id})=>{
  if(publicMode?!publicPlaybackConfig(req,env,url):env.KODIK_CATALOG_PREVIEW!=='1'||!loopback(url))return json({state:'disabled',reason:'provider_not_configured'});
  if(publicMode)await limitPublicPlayback(req,env);
  else{const u=await requireUser(req,env);if(u.role!=='admin')throw new HttpError(403,'Только для админа');}
  if(!/^\d{1,10}$/.test(id)||Number(id)<1)throw bad('Некорректный тайтл');
  const cfg=configuredMode(req,env,url,publicMode);
  if(!cfg)return json({state:'unavailable',reason:'provider_unavailable'});
  const a=await getAnime(id).catch(()=>null);
  if(!a||a.id!==Number(id)||!a.shikimoriId||a.statusAlias==='announcement'||(publicMode&&!publicTitleAllowed(cfg,a.shikimoriId)))return json({state:'unavailable',reason:'title_not_available'});
  const total=a.episodes?.count??0, aired=a.episodes?.aired|| (a.statusAlias==='released'?(total|| (a.kindAlias==='movie'?1:0)):0);
  if(!Number.isSafeInteger(aired)||aired<1||aired>100000)return json({state:'unavailable',reason:'title_not_available'});
  const kind=a.kindAlias==='movie'?'movie':a.kindAlias==='tv'||a.kindAlias==='ona'||a.kindAlias==='ova'?'serial':null;
  if(!kind)return json({state:'unavailable',reason:'title_not_available'});
  return json(sanitizePublic(await lookupKodikCatalog({animeId:a.id,shikimoriId:a.shikimoriId,aired:Math.min(aired,total||aired),kind,country:cfg.country},cfg.token,fetcher(env)),publicMode));
});

// Direct provider iframe with separate explicit per-title authorization.
router.get(path('source/:id'), async(req,{env,url},{id})=>{
 const disabled={state:'disabled',reason:'provider_not_configured'};
 const unavailable={state:'unavailable',reason:'title_not_available'};
 if(publicMode?!publicPlaybackConfig(req,env,url):env.KODIK_EMBED_PREVIEW!=='1'||env.KODIK_CATALOG_PREVIEW!=='1'||!loopback(url))return json(disabled);
 if(publicMode)await limitPublicPlayback(req,env);
 else{const u=await requireUser(req,env);if(u.role!=='admin')throw new HttpError(403,'Только для админа');}
 const episode=url.searchParams.get('episode')??'',track=url.searchParams.get('track')??'';
 if(!/^\d{1,10}$/.test(id)||!/^\d{1,6}$/.test(episode)||!/^\d{1,10}$/.test(track)||Number(episode)<1||Number(track)<1)throw bad('Некорректный выбор');
 const cfg=configuredMode(req,env,url,publicMode);
 if(!cfg?.origins.length)return json(disabled);
 const a=await getAnime(id).catch(()=>null);
 if(!a||a.id!==Number(id)||!a.shikimoriId||!(publicMode?publicTitleAllowed(cfg,a.shikimoriId):authorizedTitle(cfg.ids,a.shikimoriId))||a.statusAlias==='announcement')return json(unavailable);
 const total=a.episodes?.count??0, aired=a.episodes?.aired||(a.statusAlias==='released'?(total||(a.kindAlias==='movie'?1:0)):0);
 const kind=a.kindAlias==='movie'?'movie':['tv','ona','ova'].includes(a.kindAlias??'')?'serial':null;
 if(!kind||!Number.isSafeInteger(aired)||aired<1||aired>100000||Number(episode)>Math.min(aired,total||aired))return json(unavailable);
 return json(sanitizePublic(await lookupKodikSource({animeId:a.id,shikimoriId:a.shikimoriId,aired:Math.min(aired,total||aired),kind,country:cfg.country},cfg.token,Number(episode),track,cfg.origins,fetcher(env)),publicMode));
});


 // Account writes remain scoped to the signed-in user and the same source checks.
router.post(path('progress/:id'),async(req,{env,url},{id})=>{
 const u=await account(req,env,url);
 if(!/^\d{1,10}$/.test(id)||Number(id)<1)throw bad('Некорректный тайтл');
 const cfg=configuredMode(req,env,url,publicMode);
 if(!cfg?.origins.length)throw new HttpError(403,'Источник не настроен');
 const c=await readPlaybackBody(req,32768);
 if(!posInt(c.episode)||c.episode>100000)throw bad('Некорректная серия');
 const a=await getAnime(id).catch(()=>null);
 if(!a||a.id!==Number(id)||!a.shikimoriId||!(publicMode?publicTitleAllowed(cfg,a.shikimoriId):authorizedTitle(cfg.ids,a.shikimoriId))||a.statusAlias==='announcement')throw bad('Тайтл недоступен');
 const total=a.episodes?.count??0,rawAired=a.episodes?.aired||(a.statusAlias==='released'?(total||(a.kindAlias==='movie'?1:0)):0);
 const aired=Math.min(rawAired,total||rawAired);
 const kind=a.kindAlias==='movie'?'movie':['tv','ona','ova'].includes(a.kindAlias??'')?'serial':null;
 if(!kind||!posInt(aired)||aired>100000||c.episode>aired)throw bad('Серия недоступна');
 const history=await readKodikHistory(env,u.id,a.id);
 const markerRow=await env.DB.prepare('SELECT data FROM guides WHERE anime_id=?').bind(a.id).first<{data:string}>();
 let guide:unknown;
 if(markerRow){try{guide=JSON.parse(markerRow.data);}catch{/* no unverified markers */}}
 if(guide===undefined)guide=(guidesArchive as Record<string,unknown>)[String(a.id)];
 const markers=readWatchMarkers(a.id,guide).markers;
 const skipTimes=new Map<number,{duration:number;segments:readonly import('../../shared/skipTimes').SkipSegment[]}>();
 if(c.kind==='played'){
  if(typeof c.trackId!=='string'||!/^\d{1,10}$/.test(c.trackId)||!posInt(c.season)||!validVideoDuration(c.duration))throw bad('Некорректный источник');
  const source=await lookupKodikSource({animeId:a.id,shikimoriId:a.shikimoriId,aired,kind,country:cfg.country},cfg.token,c.episode,c.trackId,cfg.origins,fetcher(env));
  if(source.state!=='available'||source.season!==c.season)throw new HttpError(409,'Источник не подтверждён');
  if(c.tailSkipped!==undefined&&!parseTerminalRange(c.tailSkipped,c.duration,Number(c.position)))throw bad('Некорректный пропуск конца серии');
  if((Array.isArray(c.approvedSkips)&&c.approvedSkips.length)||(c.tailSkipped!==undefined&&!validatedTail(c.tailSkipped,c.duration,Number(c.position)))){
   const times=skipEnabled(env)?await lookupPlaybackSkipTimes(source,a.malId,c.duration,url.origin).catch(()=>null):null;
   if(times?.state==='available')skipTimes.set(c.episode,{duration:times.duration,segments:times.segments});
   else {c.approvedSkips=[];if(!validatedTail(c.tailSkipped,c.duration,Number(c.position)))delete c.tailSkipped;} // unavailable verification is not credited
  }
 }
 const plan=planKodikProgress([c],{...history,aired,markers,nominalSeconds:a.durationMin?a.durationMin*60:null,skipTimes});
 if(plan.state!=='ready')throw bad('Просмотр или пропуск не подтверждён');
 const result=plan.rows.length?await writeKodikCredit(env,u.id,a,aired,plan.rows[0]):{changed:false};
 await clearEpisodeMark(env,u.id,a.id,c.episode);
 const actual=await readKodikHistory(env,u.id,a.id);
 return json({state:'saved',changed:result.changed,contiguous:actual.contiguous,kind:actual.existing.get(c.episode)??null});
});


async function kodikResumeContext(req:Request,env:Env,url:URL,id:string){
 const u=await account(req,env,url);
 const cfg=configuredMode(req,env,url,publicMode);
 if(!cfg?.origins.length)throw bad('Источник недоступен');
 if(!/^\d{1,10}$/.test(id)||Number(id)<1)throw bad('Некорректный тайтл');
 const a=await getAnime(id).catch(()=>null);
 if(!a||a.id!==Number(id)||!a.shikimoriId||!(publicMode?publicTitleAllowed(cfg,a.shikimoriId):authorizedTitle(cfg.ids,a.shikimoriId))||a.statusAlias==='announcement')throw bad('Тайтл недоступен');
 const total=a.episodes?.count??0,rawAired=a.episodes?.aired||(a.statusAlias==='released'?(total||(a.kindAlias==='movie'?1:0)):0);
 const aired=Math.min(rawAired,total||rawAired),kind=a.kindAlias==='movie'?'movie' as const:['tv','ona','ova'].includes(a.kindAlias??'')?'serial' as const:null;
 if(!kind||!posInt(aired)||aired>100000)throw bad('Источник недоступен');
 return {u,a,malId:a.malId,ctx:{animeId:a.id,shikimoriId:a.shikimoriId,aired,kind,country:cfg.country},origins:cfg.origins,token:cfg.token};
}
// Source-bound timestamps: same authorization as playback, including guest public playback.
router.get(path('skip-times/:id'),async(req,{env,url},{id})=>{
 const duration=Number(url.searchParams.get('duration')),ep=Number(url.searchParams.get('episode')),track=url.searchParams.get('track')??'';
 if(!validVideoDuration(duration)||!posInt(ep)||ep>100000||!/^[1-9]\d{0,9}$/.test(track))throw bad('Некорректные параметры таймкодов');
 const empty=(state:'disabled'|'unavailable')=>json({state,duration,segments:[]});
 if(!skipEnabled(env))return empty('disabled');
 const pub=publicMode?await publicAnime(req,env,url,id):null;
 if(publicMode&&!pub)return empty('disabled');
 const local=publicMode?null:await kodikResumeContext(req,env,url,id);
 const ctx=pub?{animeId:pub.a.id,shikimoriId:pub.a.shikimoriId!,aired:pub.aired,kind:pub.kind,country:pub.config.country}:local?.ctx;
 const cfg=pub?.config??local;
 if(!ctx||!cfg||ep>ctx.aired)return empty('unavailable');
 const source=await lookupKodikSource(ctx,cfg.token,ep,track,cfg.origins,fetcher(env));
 if(source.state!=='available')return empty('unavailable');
 return json(await lookupPlaybackSkipTimes(source,pub?.a.malId??local?.malId,duration,url.origin));
});
// Read the same account-scoped history when restoring the local episode grid.
router.get(path('progress/:id'),async(req,{env,url},{id})=>{
 const c=await kodikResumeContext(req,env,url,id);
 const h=await readKodikHistory(env,c.u.id,c.ctx.animeId);
 return json({contiguous:Math.min(h.contiguous,c.ctx.aired),episodes:[...h.existing].filter(([ep])=>posInt(ep)&&ep<=c.ctx.aired).map(([ep,kind])=>[ep,kind==='mark'?'played':kind]),marks:await readEpisodeMarks(env,c.u.id,c.ctx.animeId,c.ctx.aired)});
});
router.put(path('mark/:id'),async(req,{env,url},{id})=>{
 const c=await kodikResumeContext(req,env,url,id);const b=await readPlaybackBody(req,2048);
 if(!posInt(b.episode)||b.episode>c.ctx.aired||typeof b.watched!=='boolean')throw bad('Некорректная отметка');
 const saved=await writeManualMark(env,c.u.id,c.a,c.ctx.aired,b.episode,b.watched);
 return json({ok:true,contiguous:Math.min(saved.contiguous,c.ctx.aired)});
});
router.get(path('episodes/:id'),async(req,{env,url},{id})=>{
 const c=publicMode?await publicAnime(req,env,url,id):null;
 const local=publicMode?null:await kodikResumeContext(req,env,url,id);
 if(publicMode&&!c)throw notFound('Тайтл недоступен');
 const aired=c?.aired??local?.ctx.aired??0,malId=c?.a.malId??local?.malId;
 const page=Number(url.searchParams.get('page')??1);
 if(!posInt(page)||page>Math.ceil(aired/EPISODE_DETAILS_PAGE_SIZE))throw bad('Некорректная страница');
 if(!validMalId(malId))return json({page,episodes:[]});
 const cache=(globalThis as unknown as {caches?:{default?:Cache}}).caches?.default;
 const key=new Request('https://nyani.uk/__internal/episode-details-v4/'+malId+'/'+page+'/'+aired);
 try{const hit=await cache?.match(key);if(hit)return json({page,episodes:await hit.json()});}catch{/* optional cache */}
 const episodes=await localizeEpisodeTitles(env,await lookupEpisodeDetails(malId,page,aired));
 if(episodes.length)try{await cache?.put(key,new Response(JSON.stringify(episodes),{headers:{'content-type':'application/json','cache-control':episodes.length===Math.min(EPISODE_DETAILS_PAGE_SIZE,aired-(page-1)*EPISODE_DETAILS_PAGE_SIZE)&&episodes.every(e=>isRussianEpisodeTitle(e.title)&&e.thumbnail)?'public,max-age=604800':'public,max-age=300'}}));}catch{/* no cache */}
 return json({page,episodes});
});
async function resolveResumeSource(env:Env,c:Awaited<ReturnType<typeof kodikResumeContext>>,ep:unknown,track:unknown){
 if(!posInt(ep)||ep>c.ctx.aired||typeof track!=='string'||!/^\d{1,10}$/.test(track))throw bad('Некорректный выбор');
 const source=await lookupKodikSource(c.ctx,c.token,ep,track,c.origins,fetcher(env));
 if(source.state!=='available')throw new HttpError(409,'Источник не подтверждён');
 return {ep,track,season:source.season,hash:await sha256(source.url),source};
}
router.get(path('resume/:id'),async(req,{env,url},{id})=>{
 const c=await kodikResumeContext(req,env,url,id);
 const track=url.searchParams.get('track');
 if(!track){
  const row=await env.DB.prepare('SELECT track_id,episode FROM kodik_resume WHERE user_id=? AND anime_id=? ORDER BY updated_at DESC LIMIT 1').bind(c.u.id,c.ctx.animeId).first<{track_id:string;episode:number}>();
  const records=await env.DB.prepare('SELECT episode, checkpoint, updated_at FROM kodik_resume WHERE user_id=? AND anime_id=? ORDER BY updated_at DESC LIMIT 200').bind(c.u.id,c.ctx.animeId).all<{episode:number;checkpoint:string;updated_at:number}>();
  const seen=new Set<number>(),positions=[];
  for(const record of records.results){if(seen.has(record.episode))continue;try{const cp=parseKodikResume(JSON.parse(record.checkpoint));if(cp){seen.add(record.episode);positions.push({episode:record.episode,position:cp.position,duration:cp.duration,complete:cp.complete,updatedAt:record.updated_at});}}catch{/* stale record */}}
  return json({preferredTrack:row?.track_id??null,episode:row?.episode??null,positions});
 }
 const s=await resolveResumeSource(env,c,Number(url.searchParams.get('episode')),track);
 const row=await env.DB.prepare('SELECT checkpoint,updated_at FROM kodik_resume WHERE user_id=? AND anime_id=? AND episode=? AND track_id=? AND season=? AND source_hash=?').bind(c.u.id,c.ctx.animeId,s.ep,s.track,s.season,s.hash).first<{checkpoint:string;updated_at:number}>();
 let checkpoint=null;try{if(row)checkpoint=parseKodikResume(JSON.parse(row.checkpoint));}catch{/* invalid old record */}
 return json({checkpoint,sourceHash:s.hash,updatedAt:row?.updated_at??0});
});
router.put(path('resume/:id'),async(req,{env,url},{id})=>{
 const c=await kodikResumeContext(req,env,url,id);
 const b=await readPlaybackBody(req,32768);
 const checkpoint=parseKodikResume(b.checkpoint);
 if(!checkpoint)throw bad('Некорректная позиция');
 const s=await resolveResumeSource(env,c,b.episode,b.trackId);
 // Reject stale browser writes to a replaced montage by matching the exact
 // source digest supplied with the currently open, authorized iframe.
 if(b.season!==s.season||b.sourceHash!==s.hash)throw new HttpError(409,'Источник изменился');
 const resume=env.DB.prepare(`INSERT INTO kodik_resume(user_id,anime_id,episode,track_id,season,source_hash,checkpoint,updated_at)
 VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id,anime_id,episode,track_id,season) DO UPDATE SET source_hash=excluded.source_hash,checkpoint=excluded.checkpoint,updated_at=excluded.updated_at`).bind(c.u.id,c.ctx.animeId,s.ep,s.track,s.season,s.hash,JSON.stringify(checkpoint),Date.now());
 const writes=[resume];
 if(b.watch!==undefined){
  const w=b.watch as Record<string,unknown>|null;
  const observed=w&&parseKodikResume(w.checkpoint);
  if(!w||typeof w.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(w.id)||!observed||Math.abs(observed.duration-checkpoint.duration)>.25)throw bad('Некорректная сессия просмотра');
  let segments:readonly import('../../shared/skipTimes').SkipSegment[]=[];
  if((observed.approvedSkips?.length||(observed.tailSkipped&&!validatedTail(observed.tailSkipped,observed.duration,observed.position)))&&skipEnabled(env)){
   const times=await lookupPlaybackSkipTimes(s.source,c.malId,observed.duration,url.origin).catch(()=>null);
   if(times?.state==='available'&&Math.abs(times.duration-observed.duration)<=.25)segments=times.segments;
  }
  writes.push(watchTimeStatement(env,c.u.id,w.id,c.ctx.animeId,s,measuredTime(observed,segments)));
 }
 await env.DB.batch(writes);
 return json({ok:true});
});


}
function registerCommonRoutes(router:Router<Ctx>){
router.get('/api/anime/:id/skip-times', async (req, { env, url }, { id }) => {
  const publicMode=!loopback(url);
  if (publicMode?env.ANISKIP_PUBLIC!=='1'||!publicPlaybackConfig(req,env,url):env.ANISKIP_PREVIEW!=='1')
    return json({state:'disabled',duration:0,segments:[]});
  if(publicMode&&!await publicAnime(req,env,url,id))return json({state:'disabled',duration:0,segments:[]});
  const episodeRaw = url.searchParams.get('episode') ?? '';
  const durationRaw = url.searchParams.get('duration') ?? '';
  const episode = Number(episodeRaw), duration = Number(durationRaw), animeId = Number(id);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(animeId) || animeId < 1 || !/^\d+$/.test(episodeRaw) ||
      !Number.isSafeInteger(episode) || episode < 1 || !validVideoDuration(duration)) throw bad('Некорректные параметры таймкодов');
  const a = await getAnime(animeId).catch(() => null);
  if (!a || a.id !== animeId) throw notFound('Тайтл не найден');
  const aired = a.statusAlias === 'announcement' ? 0 : a.episodes?.aired || (a.statusAlias === 'released' ? a.episodes?.count || (a.kindAlias === 'movie' ? 1 : 0) : 0);
  if (!a.malId || episode > aired || (a.episodes?.count && episode > a.episodes.count))
    return json({state:'not_found',duration,segments:[]});
  return json(await lookupAniSkip(a.malId,episode,duration));
});

router.get('/api/anime/:id/watch-markers', async (_req, { env }, { id }) => {
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) < 1) throw bad('Некорректный ID тайтла');
  const animeId = Number(id);
  const row = await env.DB.prepare('SELECT data FROM guides WHERE anime_id = ?').bind(animeId).first<{ data: string }>();
  let guide: unknown;
  if (row) {
    try { guide = JSON.parse(row.data); } catch { /* повреждённый кэш не даёт ложных меток */ }
  }
  if (guide === undefined) guide = (guidesArchive as Record<string, unknown>)[String(animeId)];
  return json(readWatchMarkers(animeId, guide));
});


}
