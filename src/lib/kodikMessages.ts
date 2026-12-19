/** The documented iframe protocol. Pure codecs; no iframe mount, external request or playback activation. */
type Msg={key:'kodik_player_api';value:Record<string,unknown>};
export type KodikEvent=
 | {type:'play'|'pause'|'started'|'ended'|'enter_pip'|'exit_pip'}
 | {type:'time'|'position'|'duration'|'seek';seconds:number}
 | {type:'volume';volume:number;muted:boolean}
 | {type:'speed';speed:number}
 | {type:'episode';episode:number|null;season:number|null;trackId:string;label:string}
 | {type:'skip';label:string};
export type KodikCommand=
 | {method:'play'|'pause'|'mute'|'unmute'|'enter_pip'|'exit_pip'|'get_time'}
 | {method:'seek';seconds:number}
 | {method:'volume';volume:number}
 | {method:'speed';speed:number}
 | {method:'change_episode';season?:number;episode:number;without_reload?:boolean};
const rec=(v:unknown):Record<string,unknown>|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const range=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const int=(v:unknown,min:number,max:number):v is number=>range(v,min,max)&&Number.isSafeInteger(v);
const string=(v:unknown,max=120):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const MAX=86400;
export function approvedOrigin(value:string,allowed:readonly string[]):string|null{
 try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value&&!u.username&&!u.password&&allowed.includes(u.origin)?u.origin:null;}catch{return null;}
}
export function decodeKodikMessage(message:{origin:string;source:unknown;data:unknown},expectedSource:unknown,origin:string,allowed:readonly string[]):KodikEvent|null{
 if(!expectedSource||message.source!==expectedSource||message.origin!==origin||!approvedOrigin(origin,allowed))return null;
 const data=rec(message.data);if(!data)return null;
 const v=data.value,o=rec(v);
 switch(data.key){
 case 'kodik_player_play':return {type:'play'};
 case 'kodik_player_pause':return {type:'pause'};
 case 'kodik_player_video_started':return {type:'started'};
 case 'kodik_player_video_ended':return {type:'ended'};
 case 'kodik_player_enter_pip':return {type:'enter_pip'};
 case 'kodik_player_exit_pip':return {type:'exit_pip'};
 case 'kodik_player_time_update':return range(v,0,MAX)?{type:'time',seconds:v}:null;
 case 'kodik_player_time':return range(v,0,MAX)?{type:'position',seconds:v}:null;
 case 'kodik_player_duration_update':return range(v,.1,MAX)?{type:'duration',seconds:v}:null;
 case 'kodik_player_seek':return range(o?.time,0,MAX)?{type:'seek',seconds:o.time}:null;
 case 'kodik_player_speed_change':return range(o?.speed,.25,2)?{type:'speed',speed:o.speed}:null;
 case 'kodik_player_volume_change':return range(o?.volume,0,1)&&typeof o?.muted==='boolean'?{type:'volume',volume:o.volume,muted:o.muted}:null;
 case 'kodik_player_current_episode':{
  const t=rec(o?.translation);
  if(!o||!t||!int(t.id,1,1e9)||!string(t.title))return null;
  if(o.episode===null&&o.season===null)return {type:'episode',episode:null,season:null,trackId:String(t.id),label:t.title.trim()};
  if(!int(o.episode,1,100000)||!int(o.season,-1000,100000))return null;
  return {type:'episode',episode:o.episode,season:o.season,trackId:String(t.id),label:t.title.trim()};
 }
 case 'kodik_player_skip_button':return string(o?.title)?{type:'skip',label:o.title.trim()}:null;
 default:return null;
 }
}
/** Never send to '*'; caller must provide the explicitly configured HTTPS origin. */
export function encodeKodikCommand(command:KodikCommand,origin:string,allowed:readonly string[]):{message:Msg;targetOrigin:string}|null{
 if(!approvedOrigin(origin,allowed))return null;
 let value:Record<string,unknown>;
 switch(command.method){
 case 'play':case 'pause':case 'mute':case 'unmute':case 'enter_pip':case 'exit_pip':case 'get_time':value={method:command.method};break;
 case 'seek':if(!range(command.seconds,0,MAX))return null;value={method:'seek',seconds:command.seconds};break;
 case 'volume':if(!range(command.volume,0,1))return null;value={method:'volume',volume:command.volume};break;
 case 'speed':if(!range(command.speed,.25,2))return null;value={method:'speed',speed:command.speed};break;
 case 'change_episode':
  if(!int(command.episode,1,100000)||command.season!==undefined&&!int(command.season,-1000,100000)||command.without_reload!==undefined&&typeof command.without_reload!=='boolean')return null;
  value={method:'change_episode',episode:command.episode,...(command.season===undefined?{}:{season:command.season}),...(command.without_reload===undefined?{}:{without_reload:command.without_reload})};break;
 default:return null;
 }
 return {message:{key:'kodik_player_api',value},targetOrigin:origin};
}
