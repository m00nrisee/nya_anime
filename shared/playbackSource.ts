export type PlaybackSource =
 | {state:'disabled';reason:'provider_not_configured'}
 | {state:'unavailable';reason:'title_not_available'|'provider_unavailable'}
 | {state:'available';animeId:number;episode:number;season:number;trackId:string;url:string;origin:string};
