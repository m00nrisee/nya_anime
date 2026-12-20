import type { Env } from '../env';
import { logMod } from './moderation';
import type { Ctx } from '../routes';
import type { PublicProfile,SocialSettings,SocialMe,SocialReport } from '../../shared/social';
import { currentUser,requireUser } from './auth';
import { limitAction } from './auth-limit';
import { notify } from './communityRoutes';
import { body,bad,notFound,HttpError,json,now,type Router } from './http';
import { parseProfileExtras } from './community';
import { profileExtra } from './profileExtra';
import type { DmPolicy, ListsAudience } from '../../shared/community';
import { readLinks, readListPrefs } from '../../shared/community';
import { achievementsFor } from './achievements';
import { parseSocialSettings,publicHandle,publicText,publicTopItems,safeJsonArray,socialStats,compareTaste,searchName,normalizeQuery,DISCOVER_PAGE } from './social';

interface Row {user_id:number;handle:string;display_name:string;enabled:number;show_stats:number;compare_taste:number;moderated:number;bio:string;avatar:string|null;show_lists:number;dm_policy:DmPolicy;lists_audience:ListsAudience;list_prefs:string;banner:string|null;links:string;show_online:number;badge:string|null}
const identity=(r:Pick<Row,'handle'|'display_name'>)=>({handle:r.handle,displayName:r.display_name});
const settings=(r:Row):SocialSettings=>({...identity(r),enabled:!!r.enabled,showStats:!!r.show_stats,compareTaste:!!r.compare_taste,moderated:!!r.moderated,bio:r.bio??'',avatar:r.avatar??null,showLists:!!r.show_lists,dmPolicy:r.dm_policy??'mutual',listsAudience:r.lists_audience??(r.show_lists?'all':'none'),listPrefs:readListPrefs(r.list_prefs),banner:r.banner??null,links:readLinks(r.links),showOnline:r.show_online!==0});
const cols='user_id,handle,display_name,enabled,show_stats,compare_taste,moderated,bio,avatar,show_lists,dm_policy,lists_audience,list_prefs,banner,links,show_online,badge';
/** Псевдонимы, под которыми легко выдать себя за администрацию. */
const RESERVED=/^(admin|administrator|moderator|mod|support|nya|nyani|nya-anime|nya_anime|official|system|root|help|staff|messages|notifications)$/;
const COMPARE_PER_PAIR_DAY=3,COMPARE_PER_USER_DAY=30;
const validId=(v:string)=>/^\d{1,12}$/.test(v)&&Number(v)>0?Number(v):null;
async function own(env:Env,id:number){return env.DB.prepare('SELECT '+cols+' FROM social_profiles WHERE user_id=?').bind(id).first<Row>();}
async function visible(env:Env,handle:string){const h=publicHandle(handle);if(!h)throw notFound('Профиль не найден');const r=await env.DB.prepare('SELECT '+cols+' FROM social_profiles WHERE handle=? AND enabled=1 AND moderated=0').bind(h).first<Row>();if(!r)throw notFound('Профиль не найден');return r;}
async function stats(env:Env,id:number){
 const r=await env.DB.prepare("SELECT SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,SUM(MAX(episode,0)) AS episodes,SUM(CASE WHEN score BETWEEN 1 AND 10 THEN 1 ELSE 0 END) AS rated FROM entries WHERE user_id=?").bind(id).first<{completed:number|null;episodes:number|null;rated:number|null}>();
 return {...socialStats(r),achievements:await achievementsFor(env,id)};
}
async function interactions(env:Env,viewer:number,target:number){
 const row=await env.DB.prepare('SELECT EXISTS(SELECT 1 FROM social_blocks WHERE blocker_id=?1 AND target_id=?2) AS mine, EXISTS(SELECT 1 FROM social_blocks WHERE blocker_id=?2 AND target_id=?1) AS theirs, EXISTS(SELECT 1 FROM social_follows WHERE follower_id=?1 AND target_id=?2) AS following, EXISTS(SELECT 1 FROM social_follows WHERE follower_id=?2 AND target_id=?1) AS mutual').bind(viewer,target).first<{mine:number;theirs:number;following:number;mutual:number}>();
 return {mine:!!row?.mine,blocked:!!row?.mine||!!row?.theirs,following:!!row?.following,mutual:!!row?.following&&!!row?.mutual,incoming:!!row?.mutual};
}
async function me(env:Env,id:number):Promise<SocialMe>{
 const [p,s,top,follow,blocked]=await Promise.all([own(env,id),stats(env,id),env.DB.prepare('SELECT top_id FROM social_public_tops WHERE user_id=? ORDER BY published_at DESC').bind(id).all<{top_id:number}>(),
 env.DB.prepare('SELECT p.handle,p.display_name,p.avatar,EXISTS(SELECT 1 FROM social_follows rf WHERE rf.follower_id=f.target_id AND rf.target_id=f.follower_id) AS mutual FROM social_follows f JOIN social_profiles p ON p.user_id=f.target_id WHERE f.follower_id=? AND p.enabled=1 AND p.moderated=0 ORDER BY p.handle LIMIT 200').bind(id).all<Row&{mutual:number}>(),
 env.DB.prepare('SELECT handle_at_block AS handle,name_at_block AS display_name,block_key FROM social_blocks WHERE blocker_id=? ORDER BY handle_at_block LIMIT 200').bind(id).all<Row&{block_key:string}>()]);
 return {profile:p?settings(p):null,stats:s,published:top.results.map(t=>t.top_id),following:follow.results.map(x=>({...identity(x),avatar:x.avatar??null,mutual:!!x.mutual})),blocked:blocked.results.map(x=>({...identity(x),blockKey:x.block_key}))};
}
export function registerSocialRoutes(router:Router<Ctx>){
 router.get('/api/social/me',async(req,{env})=>{const u=await requireUser(req,env);return json(await me(env,u.id));});
 router.put('/api/social/me',async(req,{env})=>{
  const u=await requireUser(req,env),raw=await body<unknown>(req),p=parseSocialSettings(raw),x=parseProfileExtras(raw);
  if(!p)throw bad('Псевдоним: 3–24 латинских символа, имя: до 40 символов. Проверь настройки.');
  if(!x)throw bad('Проверь поле «О себе» (до 300 символов) и настройки списков');
  if(RESERVED.test(p.handle)&&u.role!=='admin')throw bad('Этот псевдоним зарезервирован');
  await limitAction(env,'profile:save:'+u.id,30,3600,'Слишком много изменений профиля: попробуй позже');
  const old=await own(env,u.id);
  if(old?.moderated)throw new HttpError(403,'Профиль скрыт модератором');
  const conflict=await env.DB.prepare('SELECT 1 FROM social_profiles WHERE handle=? AND user_id<>?').bind(p.handle,u.id).first();
  if(conflict)throw new HttpError(409,'Этот псевдоним уже занят');
  // Новые поля необязательны: не переданное поле сохраняет прежнее значение (у нового профиля — значение по умолчанию)
  // Аватарка берётся из загруженной картинки (avatars), а не из запроса
  const stmt=env.DB.prepare("INSERT INTO social_profiles(user_id,handle,display_name,enabled,show_stats,compare_taste,updated_at,search_name,bio,avatar,dm_policy,lists_audience,show_lists,list_prefs,banner,links,show_online) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,COALESCE(?9,''),(SELECT '/api/avatars/'||key FROM avatars WHERE user_id=?1),COALESCE(?10,'all'),COALESCE(?11,'none'),CASE WHEN COALESCE(?11,'none')='none' THEN 0 ELSE 1 END,COALESCE(?12,'{}'),(SELECT '/api/banners/'||key FROM banners WHERE user_id=?1),COALESCE(?13,'{}'),COALESCE(?14,1)) ON CONFLICT(user_id) DO UPDATE SET handle=excluded.handle,display_name=excluded.display_name,enabled=excluded.enabled,show_stats=excluded.show_stats,compare_taste=excluded.compare_taste,updated_at=excluded.updated_at,search_name=excluded.search_name,bio=COALESCE(?9,social_profiles.bio),dm_policy=COALESCE(?10,social_profiles.dm_policy),lists_audience=COALESCE(?11,social_profiles.lists_audience),show_lists=CASE WHEN COALESCE(?11,social_profiles.lists_audience)='none' THEN 0 ELSE 1 END,list_prefs=COALESCE(?12,social_profiles.list_prefs),links=COALESCE(?13,social_profiles.links),show_online=COALESCE(?14,social_profiles.show_online) WHERE social_profiles.moderated=0").bind(u.id,p.handle,p.displayName,+p.enabled,+p.showStats,+p.compareTaste,now(),searchName(p.handle,p.displayName),x.bio??null,x.dmPolicy??null,x.listsAudience??null,x.listPrefs?JSON.stringify(x.listPrefs):null,x.links?JSON.stringify(x.links):null,x.showOnline===undefined?null:+x.showOnline);
  try{const result=await env.DB.batch(p.enabled?[stmt]:[stmt,env.DB.prepare('DELETE FROM social_public_tops WHERE user_id=?').bind(u.id)]);if(!result[0].meta.changes)throw new HttpError(403,'Профиль скрыт модератором');}
  catch(e){if(String(e).includes('UNIQUE'))throw new HttpError(409,'Этот псевдоним уже занят');throw e;}
  return json(await me(env,u.id));
 });
 router.get('/api/social/discover',async(req,{env,url})=>{
  const q=normalizeQuery(url.searchParams.get('q'));
  // Себя в поиске людей не показываем
  const me=(await currentUser(req,env))?.id??0;
  if(q.length===1)return json({items:[],nextCursor:null});
  // Курсор — псевдоним последнего профиля предыдущей страницы (сортировка по псевдониму)
  const after=publicHandle(url.searchParams.get('after')??'')??'';
  const r=await env.DB.prepare('SELECT handle,display_name,avatar,banner FROM social_profiles WHERE enabled=1 AND moderated=0 AND user_id<>?4 AND handle>?2 AND (?1=\'\' OR instr(COALESCE(search_name,lower(handle)),?1)>0) ORDER BY handle LIMIT ?3').bind(q,after,DISCOVER_PAGE+1,me).all<Row>();
  const page=r.results.slice(0,DISCOVER_PAGE);
  return json({items:page.map(x=>({...identity(x),avatar:x.avatar??null,banner:x.banner??null})),nextCursor:r.results.length>DISCOVER_PAGE?page[page.length-1].handle:null});
 });
 router.get('/api/social/profiles/:handle',async(req,{env},{handle})=>{
  const p=await visible(env,handle),u=await currentUser(req,env);
  const self=u?await own(env,u.id):null,rel=u?await interactions(env,u.id,p.user_id):null;
  const [s,t]=await Promise.all([p.show_stats?stats(env,p.user_id):Promise.resolve(null),env.DB.prepare('SELECT name,items FROM social_public_tops WHERE user_id=? ORDER BY published_at DESC LIMIT 20').bind(p.user_id).all<{name:string;items:string}>()]);
  const latest=await visible(env,handle);if(latest.user_id!==p.user_id)throw notFound('Профиль не найден');
  const ownProfile=u?.id===p.user_id,canInteract=!!u&&!ownProfile&&!!self?.enabled&&!self.moderated&&!rel?.blocked;
  const extra=await profileExtra(env,p,u?.id??null,ownProfile||!!(canInteract));
  const result:PublicProfile={...identity(p),extra,stats:latest.show_stats?s:null,tops:t.results.map(x=>({name:x.name,items:publicTopItems(safeJsonArray(x.items))})),viewer:{own:ownProfile,following:!!rel?.following,mutual:!!rel?.mutual,incoming:!!rel?.incoming&&!rel?.following,blocked:!!rel?.mine,canInteract,canCompare:canInteract&&!!latest.compare_taste&&!!self?.compare_taste,canBlock:!!u&&!ownProfile}};
  return json(result);
 });
 router.post('/api/social/tops/:id',async(req,{env},{id})=>{
  const u=await requireUser(req,env),topId=validId(id),b=await body<{name?:unknown}>(req),name=publicText(b.name,60);
  if(!topId||!name)throw bad('Укажи публичное название до 60 символов');
  const p=await own(env,u.id);if(!p?.enabled||p.moderated)throw new HttpError(403,'Сначала открой публичный профиль');
  const top=await env.DB.prepare('SELECT items FROM tops WHERE id=? AND user_id=?').bind(topId,u.id).first<{items:string}>();
  if(!top)throw notFound('Топ не найден');
  const items=publicTopItems(safeJsonArray(top.items));if(!items.length)throw bad('В топе нет подходящих карточек');
  const r=await env.DB.prepare("INSERT INTO social_public_tops(user_id,top_id,name,items,published_at) SELECT ?1,?2,?3,?4,?5 WHERE EXISTS(SELECT 1 FROM social_profiles WHERE user_id=?1 AND enabled=1 AND moderated=0) AND EXISTS(SELECT 1 FROM tops WHERE id=?2 AND user_id=?1) AND ((SELECT COUNT(*) FROM social_public_tops WHERE user_id=?1)<20 OR EXISTS(SELECT 1 FROM social_public_tops WHERE user_id=?1 AND top_id=?2)) ON CONFLICT(user_id,top_id) DO UPDATE SET name=excluded.name,items=excluded.items,published_at=excluded.published_at").bind(u.id,topId,name,JSON.stringify(items),now()).run();
  if(!r.meta.changes)throw bad('Не удалось опубликовать: максимум 20 топов или профиль закрыт');
  return json({ok:true});
 });
 router.del('/api/social/tops/:id',async(req,{env},{id})=>{const u=await requireUser(req,env),topId=validId(id);if(!topId)throw bad('Некорректный топ');await env.DB.prepare('DELETE FROM social_public_tops WHERE user_id=? AND top_id=?').bind(u.id,topId).run();return json({ok:true});});
 // Друзья: подписка — это заявка; если тебя уже добавили, заявка сразу становится дружбой.
 router.post('/api/social/profiles/:handle/follow',async(req,{env},{handle})=>{
  const u=await requireUser(req,env),p=await visible(env,handle);if(u.id===p.user_id)throw bad('Это твой профиль');
  await limitAction(env,'friend:'+u.id,60,86400,'Слишком много заявок в друзья за день');
  const r=await env.DB.prepare('INSERT OR IGNORE INTO social_follows(follower_id,target_id,created_at) SELECT ?1,?2,?3 WHERE EXISTS(SELECT 1 FROM social_profiles WHERE user_id=?1 AND enabled=1 AND moderated=0) AND EXISTS(SELECT 1 FROM social_profiles WHERE user_id=?2 AND enabled=1 AND moderated=0) AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id=?1 AND target_id=?2) OR (blocker_id=?2 AND target_id=?1)) AND (SELECT COUNT(*) FROM social_follows WHERE follower_id=?1)<500').bind(u.id,p.user_id,now()).run();
  const rel=await interactions(env,u.id,p.user_id);
  if(!r.meta.changes){if(!rel.following||rel.blocked)throw bad('Заявка недоступна или достигнут лимит друзей');}
  else await notify(env,p.user_id,rel.mutual?'friend':'follow',u.id,null);
  return json({ok:true,friends:rel.mutual});
 });
 /** Отменить свою заявку или удалить из друзей (связь убирается в обе стороны). */
 router.del('/api/social/profiles/:handle/follow',async(req,{env},{handle})=>{
  const u=await requireUser(req,env),h=publicHandle(handle);if(!h)throw bad('Некорректный профиль');
  await env.DB.prepare('DELETE FROM social_follows WHERE (follower_id=?1 AND target_id IN (SELECT user_id FROM social_profiles WHERE handle=?2)) OR (target_id=?1 AND follower_id IN (SELECT user_id FROM social_profiles WHERE handle=?2))').bind(u.id,h).run();
  return json({ok:true});
 });
 /** Отклонить входящую заявку. */
 router.post('/api/social/profiles/:handle/decline',async(req,{env},{handle})=>{
  const u=await requireUser(req,env),h=publicHandle(handle);if(!h)throw bad('Некорректный профиль');
  await env.DB.prepare('DELETE FROM social_follows WHERE target_id=?1 AND follower_id IN (SELECT user_id FROM social_profiles WHERE handle=?2) AND NOT EXISTS (SELECT 1 FROM social_follows x WHERE x.follower_id=?1 AND x.target_id=social_follows.follower_id)').bind(u.id,h).run();
  return json({ok:true});
 });
 /** Мои друзья и заявки: входящие (меня добавили, я — нет) и исходящие. */
 router.get('/api/friends',async(req,{env})=>{
  const u=await requireUser(req,env);
  const q=(sql:string)=>env.DB.prepare(sql).bind(u.id).all<any>().then(r=>r.results.map(x=>({...identity(x),avatar:x.avatar??null,banner:x.banner??null,since:x.since})));
  const [friends,incoming,outgoing]=await Promise.all([
   q('SELECT s.handle,s.display_name,s.avatar,s.banner,MAX(f.created_at,b.created_at) AS since FROM social_follows f JOIN social_follows b ON b.follower_id=f.target_id AND b.target_id=f.follower_id JOIN social_profiles s ON s.user_id=f.target_id WHERE f.follower_id=?1 AND s.enabled=1 AND s.moderated=0 ORDER BY since DESC LIMIT 500'),
   q('SELECT s.handle,s.display_name,s.avatar,s.banner,f.created_at AS since FROM social_follows f JOIN social_profiles s ON s.user_id=f.follower_id WHERE f.target_id=?1 AND s.enabled=1 AND s.moderated=0 AND NOT EXISTS(SELECT 1 FROM social_follows b WHERE b.follower_id=?1 AND b.target_id=f.follower_id) AND NOT EXISTS(SELECT 1 FROM social_blocks k WHERE k.blocker_id=?1 AND k.target_id=f.follower_id) ORDER BY since DESC LIMIT 200'),
   q('SELECT s.handle,s.display_name,s.avatar,s.banner,f.created_at AS since FROM social_follows f JOIN social_profiles s ON s.user_id=f.target_id WHERE f.follower_id=?1 AND s.enabled=1 AND s.moderated=0 AND NOT EXISTS(SELECT 1 FROM social_follows b WHERE b.follower_id=f.target_id AND b.target_id=?1) ORDER BY since DESC LIMIT 200'),
  ]);
  return json({friends,incoming,outgoing});
 });
 router.post('/api/social/profiles/:handle/block',async(req,{env},{handle})=>{
  const u=await requireUser(req,env),p=await visible(env,handle);if(u.id===p.user_id)throw bad('Это твой профиль');
  const existing=await interactions(env,u.id,p.user_id);
  if(!existing.mine){
    const r=await env.DB.prepare('INSERT OR IGNORE INTO social_blocks(blocker_id,target_id,block_key,handle_at_block,name_at_block) SELECT ?1,?2,?3,?4,?5 WHERE (SELECT COUNT(*) FROM social_blocks WHERE blocker_id=?1)<200').bind(u.id,p.user_id,crypto.randomUUID(),p.handle,p.display_name).run();
    if(!r.meta.changes&&!(await interactions(env,u.id,p.user_id)).mine)throw bad('Достигнут лимит блокировок');
  }
  await env.DB.prepare('DELETE FROM social_follows WHERE (follower_id=?1 AND target_id=?2) OR (follower_id=?2 AND target_id=?1)').bind(u.id,p.user_id).run();
  return json({ok:true});
 });
 router.del('/api/social/profiles/:handle/block',async(req,{env},{handle})=>{
  const u=await requireUser(req,env),h=publicHandle(handle);if(!h)throw bad('Некорректный профиль');await env.DB.prepare('DELETE FROM social_blocks WHERE blocker_id=? AND target_id IN (SELECT user_id FROM social_profiles WHERE handle=?)').bind(u.id,h).run();return json({ok:true});
 });
 router.del('/api/social/blocks/:key',async(req,{env},{key})=>{const u=await requireUser(req,env);if(!/^[a-f0-9-]{36}$/.test(key))throw bad('Некорректная блокировка');await env.DB.prepare('DELETE FROM social_blocks WHERE blocker_id=? AND block_key=?').bind(u.id,key).run();return json({ok:true});});
 router.get('/api/social/profiles/:handle/compare',async(req,{env},{handle})=>{
  const u=await requireUser(req,env),p=await visible(env,handle),self=await own(env,u.id);
  if(u.id===p.user_id||!self?.enabled||self.moderated||!self.compare_taste||!p.compare_taste||(await interactions(env,u.id,p.user_id)).blocked)throw new HttpError(403,'Сравнение вкусов недоступно');
  // Частые повторные сравнения с подстройкой своих оценок позволили бы угадывать чужие оценки — ограничиваем.
  await limitAction(env,'compare:pair:'+u.id+':'+p.user_id,COMPARE_PER_PAIR_DAY,86400,'Сравнение с этим профилем можно обновлять не чаще нескольких раз в день');
  await limitAction(env,'compare:user:'+u.id,COMPARE_PER_USER_DAY,86400,'Достигнут дневной лимит сравнений');
  const rows=await env.DB.prepare('SELECT a.score AS mine,b.score AS theirs FROM entries a JOIN entries b ON b.anime_id=a.anime_id WHERE a.user_id=? AND b.user_id=? AND a.score BETWEEN 1 AND 10 AND b.score BETWEEN 1 AND 10 LIMIT 10000').bind(u.id,p.user_id).all<{mine:number;theirs:number}>();
  return json(compareTaste(rows.results));
 });
 router.post('/api/social/profiles/:handle/report',async(req,{env},{handle})=>{
  const u=await requireUser(req,env),p=await visible(env,handle),b=await body<{reason?:unknown}>(req);
  if(u.id===p.user_id||!['spam','offensive','impersonation','other'].includes(String(b.reason)))throw bad('Некорректная жалоба');
  const r=await env.DB.prepare("INSERT OR IGNORE INTO social_reports(reporter_id,target_id,reason,created_at) SELECT ?1,?2,?3,?4 WHERE (SELECT COUNT(*) FROM social_reports WHERE reporter_id=?1 AND created_at>?5)<10").bind(u.id,p.user_id,String(b.reason),now(),now()-86400).run();
  if(!r.meta.changes)throw bad('Жалоба уже отправлена или достигнут дневной лимит');
  return json({ok:true});
 });
 router.get('/api/admin/social-reports',async(req,{env})=>{
  const u=await requireUser(req,env);if(u.role!=='admin')throw new HttpError(403,'Только для админа');
  const r=await env.DB.prepare("SELECT r.id,p.handle,p.display_name AS displayName,r.reason,r.state,p.moderated FROM social_reports r JOIN social_profiles p ON p.user_id=r.target_id ORDER BY (r.state='open') DESC,r.created_at DESC LIMIT 100").all<SocialReport>();
  return json({items:r.results.map(x=>({...x,moderated:!!x.moderated}))});
 });
 router.post('/api/admin/social-reports/:id',async(req,{env},{id})=>{
  const u=await requireUser(req,env),reportId=validId(id),b=await body<{action?:unknown}>(req);if(u.role!=='admin')throw new HttpError(403,'Только для админа');
  if(!reportId||!['hide','dismiss','restore'].includes(String(b.action)))throw bad('Некорректное действие');
  const row=await env.DB.prepare('SELECT target_id,state FROM social_reports WHERE id=?').bind(reportId).first<{target_id:number;state:string}>();if(!row)throw notFound('Жалоба не найдена');
  if(b.action==='hide')await env.DB.batch([env.DB.prepare('UPDATE social_profiles SET enabled=0,moderated=1 WHERE user_id=?').bind(row.target_id),env.DB.prepare('DELETE FROM social_public_tops WHERE user_id=?').bind(row.target_id),env.DB.prepare("UPDATE social_reports SET state='hidden' WHERE target_id=? AND state='open'").bind(row.target_id)]);
  else if(b.action==='restore')await env.DB.prepare('UPDATE social_profiles SET moderated=0,enabled=0 WHERE user_id=? AND moderated=1').bind(row.target_id).run();
  else await env.DB.prepare("UPDATE social_reports SET state='dismissed' WHERE id=? AND state='open'").bind(reportId).run();
  await logMod(env,u.id,`profile:${b.action}`,`жалоба #${reportId}`);
  return json({ok:true});
 });
}
