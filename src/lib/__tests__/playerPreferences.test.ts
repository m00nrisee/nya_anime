import {describe,it,expect} from 'vitest';
import {DEFAULT_PLAYER_PREFERENCES,normalizePlayerPreferences,loadPlayerPreferences,savePlayerPreferences,PLAYER_PREFS_KEY} from '../../../shared/playerPreferences';
import {restoreTrackPreference,type AvailableCatalog} from '../../../shared/playbackCatalog';
const catalog:AvailableCatalog={state:'available',animeId:42,episodes:[{number:1,tracks:[{id:'a',label:'Тест A',kind:'dub'},{id:'b',label:'Тест B',kind:'sub'}]},{number:2,tracks:[{id:'a',label:'Тест A',kind:'dub'}]}]};
describe('player preferences',()=>{
  it('keeps safe defaults',()=>expect(normalizePlayerPreferences(null)).toEqual(DEFAULT_PLAYER_PREFERENCES));
  it('saves explicitly selected settings',()=>expect(normalizePlayerPreferences({skipFillers:true,autoAdvance:true,autoSkipOpening:true,autoSkipEnding:true,autoResume:true,theater:true,volume:.5,muted:true,rate:1.5})).toEqual({skipFillers:true,autoAdvance:true,autoSkipOpening:true,autoSkipEnding:true,autoResume:true,theater:true,volume:.5,muted:true,rate:1.5}));
  it('ignores malformed settings and unknown fields',()=>expect(normalizePlayerPreferences({skipFillers:'true',autoAdvance:1,volume:2,rate:NaN,muted:null,unknown:'secret'})).toEqual(DEFAULT_PLAYER_PREFERENCES));
  it('loads and saves only preferences',()=>{
    const data=new Map<string,string>();
    const storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
    const prefs={...DEFAULT_PLAYER_PREFERENCES,skipFillers:true,volume:.3};
    savePlayerPreferences(storage,prefs);
    expect([...data.keys()]).toEqual([PLAYER_PREFS_KEY]);
    expect(loadPlayerPreferences(storage)).toEqual(prefs);
  });
  it('falls back if localStorage is unavailable or corrupted',()=>{
    const storage={getItem:()=>{throw Error('denied');},setItem:()=>{throw Error('denied');}};
    expect(loadPlayerPreferences(storage)).toEqual(DEFAULT_PLAYER_PREFERENCES);
    savePlayerPreferences(storage,DEFAULT_PLAYER_PREFERENCES);
    expect(loadPlayerPreferences({...storage,getItem:()=>'{bad'})).toEqual(DEFAULT_PLAYER_PREFERENCES);
  });
  it('restores the exact chosen track for the same anime',()=>expect(restoreTrackPreference(catalog,1,{animeId:42,trackId:'b'})).toEqual({episode:1,trackId:'b'}));
  it('asks for a new choice rather than silently substituting a missing track',()=>expect(restoreTrackPreference(catalog,2,{animeId:42,trackId:'b'})).toBeNull());
  it('does not transfer track IDs between anime',()=>expect(restoreTrackPreference(catalog,1,{animeId:12,trackId:'b'})).toEqual({episode:1,trackId:'a'}));
});
