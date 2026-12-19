import type {Env} from '../env';
import {authorizedTitle,parsePreviewOrigins} from './kodikSource';
import {limitAction} from './auth-limit';
import {HttpError} from './http';

export function publicPlaybackConfig(req:Request,env:Env,url:URL){
 if(env.KODIK_PUBLIC_ENABLED!=='1'||url.origin!=='https://nyani.uk'||!env.KODIK_API_TOKEN)return null;
 const country=req.cf?.country;
 if(typeof country!=='string'||!/^[A-Z]{2}$/.test(country)||['XX','ZZ'].includes(country))return null;
 const countries=(env.KODIK_PUBLIC_COUNTRIES??'').split(',').map(v=>v.trim()).filter(Boolean);
 if(!countries.includes(country)||countries.some(c=>!/^[A-Z]{2}$/.test(c)||['XX','ZZ'].includes(c)))return null;
 const ids=env.KODIK_PUBLIC_SHIKIMORI_IDS;
 if(!ids||!ids.split(',').every(v=>/^[1-9]\d{0,9}$/.test(v.trim())))return null;
 const origins=parsePreviewOrigins(env.KODIK_PUBLIC_ORIGINS);
 if(!origins.length)return null;
 return {country,ids,origins,token:env.KODIK_API_TOKEN};
}
export const publicTitleAllowed=(config:NonNullable<ReturnType<typeof publicPlaybackConfig>>,shikimoriId:number)=>authorizedTitle(config.ids,shikimoriId);
export async function limitPublicPlayback(req:Request,env:Env,scope='read'){
 const ip=req.headers.get('cf-connecting-ip');
 if(!ip||ip.length>64)throw new HttpError(403,'Источник запроса не подтверждён');
 await limitAction(env,'kodik-public:'+scope+':'+ip,scope==='write'?45:90,60,'Слишком много запросов к плееру. Попробуй через минуту.');
}
