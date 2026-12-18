import type { AnimeCard } from '../../shared/types';
import type { PersonalRecommendation, WrappedResult, WrappedTitle } from '../../shared/personal';
import { BANNED_GENRES } from './yani';

const demographic = new Set(['Сёнэн','Сэйнэн','Сёдзё','Дзёсэй']);
/** Детерминированная подборка без ИИ, без повторного предложения тайтлов из трекера. */
export function rankPersonal(cards: AnimeCard[], excluded: ReadonlySet<number>, weights: ReadonlyMap<string,number>): PersonalRecommendation[] {
  const seen = new Set<number>();
  return cards.filter(a => {
    if (!a.id || !a.url || seen.has(a.id) || excluded.has(a.id) || a.genres.some(g => BANNED_GENRES.has(g)) ||
        !a.episodes?.aired || ['announcement','announce'].includes(a.statusAlias || '')) return false;
    seen.add(a.id); return true;
  }).map(anime => {
    const matches = [...new Set(anime.genres)].filter(g => !demographic.has(g) && (weights.get(g) ?? 0) > 0)
      .sort((a,b) => (weights.get(b) ?? 0) - (weights.get(a) ?? 0) || a.localeCompare(b,'ru'));
    const affinity = [...new Set(anime.genres)].filter(g => !demographic.has(g)).reduce((n,g) => n + Math.max(-3,Math.min(3,weights.get(g) ?? 0)),0);
    return {anime, reason: matches.length ? 'Твои любимые жанры: ' + matches.slice(0,3).join(', ') : 'Высокий рейтинг в каталоге', rank: affinity * 2 + (anime.rating ?? 0)};
  }).sort((a,b) => b.rank-a.rank || a.anime.id-b.anime.id).slice(0,12).map(({anime,reason}) => ({anime,reason}));
}
export function yearBounds(year: number) {
  return { start: Date.UTC(year,0,1)/1000-18000, end: Date.UTC(year+1,0,1)/1000-18000 };
}
export interface WrappedRow { anime_id: number; episode: number; minutes: number; day: string; title: string | null; url: string | null; poster: string | null; score: number | null; genres: string | null; filler?: number | null }
export function summarizeYear(year: number, rows: WrappedRow[], completed: number): WrappedResult {
  const days = new Map<string,number>(), titles = new Map<number,WrappedTitle>(), genres = new Map<string,number>();
  const months = Array.from({length:12},(_,i)=>({month:i+1,episodes:0,minutes:0}));
  const seen = new Set<string>();
  let episodes=0, minutes=0, fillers=0;
  for (const row of [...rows].sort((a,b)=>a.day.localeCompare(b.day))) {
    const month = Number(row.day.slice(5,7));
    if (!row.day.startsWith(String(year)+'-') || !months[month-1] || !Number.isSafeInteger(row.episode) || row.episode<1) continue;
    const key = row.anime_id+':'+row.episode;
    if (seen.has(key)) continue;
    seen.add(key);
    const mins = Number.isFinite(row.minutes) ? Math.max(0,row.minutes) : 0;
    episodes++; minutes+=mins; if (row.filler) fillers++;
    months[month-1].episodes++; months[month-1].minutes+=mins;
    days.set(row.day,(days.get(row.day) ?? 0)+1);
    let title=titles.get(row.anime_id);
    if (!title) {
      title={animeId:row.anime_id,title:row.title,url:row.url,poster:row.poster,score:row.score,episodes:0,minutes:0};
      titles.set(row.anime_id,title);
      try { const parsed:unknown=JSON.parse(row.genres || '[]'); if(Array.isArray(parsed)) for (const g of new Set(parsed)) if(typeof g==='string'&&!demographic.has(g)&&!BANNED_GENRES.has(g)) genres.set(g,(genres.get(g)??0)+1); } catch { /* старая запись */ }
    }
    title.episodes++; title.minutes+=mins;
  }
  const list=[...titles.values()];
  const scored=list.filter(t=>typeof t.score==='number'&&t.score>=1&&t.score<=10);
  const favorite=scored.filter(t=>t.title&&t.url).sort((a,b)=>(b.score??0)-(a.score??0)||b.episodes-a.episodes||a.animeId-b.animeId)[0]??null;
  return {year,episodes,minutes,titles:titles.size,completed,averageScore:scored.length?Math.round(scored.reduce((n,t)=>n+(t.score??0),0)/scored.length*10)/10:null,activeDays:days.size,
    days:[...days].map(([day,episodes])=>({day,episodes})),months,genres:[...genres].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'ru')).slice(0,8).map(([name,count])=>({name,count})),favorite,skippedFillers:episodes?fillers:null};
}
