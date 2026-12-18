export const STRICT_SPOILER_KEY='nya.spoilers.strict.v1';
type StorageLike={getItem(key:string):string|null;setItem(key:string,value:string):void};
function browserStorage():StorageLike|undefined{try{return window.localStorage;}catch{return undefined;}}
export function readStrictSpoilers(storage=browserStorage()):boolean{try{return storage?.getItem(STRICT_SPOILER_KEY)==='1';}catch{return false;}}
export function saveStrictSpoilers(value:boolean,storage=browserStorage()):boolean{try{if(!storage)return false;storage.setItem(STRICT_SPOILER_KEY,value?'1':'0');return true;}catch{return false;}}
export function readGuideSpoilers(storage=browserStorage()):boolean{try{return storage?.getItem('guide.spoil')!=='0';}catch{return true;}}
export function saveGuideSpoilers(value:boolean,storage=browserStorage()){try{storage?.setItem('guide.spoil',value?'1':'0');}catch{/* optional preference */}}
export function hideArcName(enabled:boolean,strict:boolean,episode:number,arc:{from:number;to:number},index:number,current:number):boolean{
 return enabled&&(strict?episode<arc.to:episode<arc.from-1&&index!==current&&index!==0);
}
export function showArcNote(enabled:boolean,episode:number,arc:{to:number}):boolean{return !enabled||episode>=arc.to;}
