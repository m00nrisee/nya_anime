/** Настройки браузера (без ID пользователя, токенов и истории просмотра). */
export interface PlayerPreferences {
  skipFillers: boolean;
  autoAdvance: boolean;
  autoSkipOpening: boolean;
  autoSkipEnding: boolean;
  autoResume: boolean;
  theater: boolean;
  volume: number;
  muted: boolean;
  rate: number;
}
export const DEFAULT_PLAYER_PREFERENCES: PlayerPreferences = {
  skipFillers:false, autoAdvance:false, autoSkipOpening:true, autoSkipEnding:true, autoResume:false, theater:false, volume:1, muted:false, rate:1
};
export const PLAYER_PREFS_KEY = 'nya.player-preferences.v2';
const OLD_PREFS_KEY = 'nya.player-preferences.v1';

const object = (v:unknown):v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const boolean = (v:unknown,fallback:boolean) => typeof v === 'boolean' ? v : fallback;
const number = (v:unknown,min:number,max:number,fallback:number) =>
  typeof v === 'number' && Number.isFinite(v) && v>=min && v<=max ? v : fallback;

export function normalizePlayerPreferences(v:unknown):PlayerPreferences {
  const p = object(v) ? v : {};
  const d = DEFAULT_PLAYER_PREFERENCES;
  return {
    skipFillers:boolean(p.skipFillers,d.skipFillers),
    autoAdvance:boolean(p.autoAdvance,d.autoAdvance),
    autoSkipOpening:boolean(p.autoSkipOpening,d.autoSkipOpening),
    autoSkipEnding:boolean(p.autoSkipEnding,d.autoSkipEnding),
    autoResume:boolean(p.autoResume,d.autoResume),
    theater:boolean(p.theater,d.theater),
    volume:number(p.volume,0,1,d.volume),
    muted:boolean(p.muted,d.muted),
    rate:number(p.rate,.25,4,d.rate)
  };
}
export interface PreferenceStorage { getItem(key:string):string|null; setItem(key:string,value:string):void }
export function loadPlayerPreferences(storage?:PreferenceStorage):PlayerPreferences {
  try {
    const value = storage?.getItem(PLAYER_PREFS_KEY);
    if (value) return normalizePlayerPreferences(JSON.parse(value));
    // В v1 автопропуск был выключен по умолчанию и записывался вместе с громкостью: это не выбор человека
    const old = storage?.getItem(OLD_PREFS_KEY), prev: unknown = old ? JSON.parse(old) : null;
    if (!object(prev)) return normalizePlayerPreferences(null);
    return normalizePlayerPreferences({ ...prev, autoSkipOpening: undefined, autoSkipEnding: undefined, ...(prev.muted === true && prev.volume === 0 ? { volume: 1 } : {}) });
  }
  catch { return normalizePlayerPreferences(null); }
}
export function savePlayerPreferences(storage:PreferenceStorage|undefined,prefs:PlayerPreferences):void {
  try { storage?.setItem(PLAYER_PREFS_KEY,JSON.stringify(normalizePlayerPreferences(prefs))); }
  catch { /* Плеер работает и без локального хранилища. */ }
}
