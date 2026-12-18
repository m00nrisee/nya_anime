export interface BackupHistoryItem { anime_id:number; episode:number; minutes:number; at:number; filler_skipped:0|1 }
function integer(n:unknown,min:number,max:number):n is number{return typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;}
/** Older backups have no history. Reject bad rows before any DB write; no exported user IDs are trusted. */
export function validateBackupHistory(value:unknown,now:number):BackupHistoryItem[]|null {
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>50000)return null;
  const unique=new Map<string,BackupHistoryItem>();
  for(const h of value){
    if(!h||typeof h!=='object'||!integer(h.anime_id,1,Number.MAX_SAFE_INTEGER)||!integer(h.episode,1,100000)||!integer(h.minutes,0,1440)||(h.filler_skipped!==undefined&&h.filler_skipped!==0&&h.filler_skipped!==1)||(h.minutes===0&&h.filler_skipped!==1)||!integer(h.at,1,now+86400))return null;
    const key=[h.anime_id,h.episode,h.at].join(':');
    if(!unique.has(key))unique.set(key,{anime_id:h.anime_id,episode:h.episode,minutes:h.minutes,at:h.at,filler_skipped:h.filler_skipped===1?1:0});
  }
  return [...unique.values()];
}
