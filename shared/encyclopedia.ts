export type FactKind='character'|'voice'|'director'|'production';
export interface EncyclopediaFact { id:string; name:string; kind:FactKind; role?:{id:string;name:string} }
export type EncyclopediaResult={state:'available'|'no_data'|'unavailable'|'ambiguous';workId:string|null;facts:EncyclopediaFact[]};
